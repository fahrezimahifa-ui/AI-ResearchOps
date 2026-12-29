from __future__ import annotations

import contextvars
import json
import math
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Callable

import numpy as np
from sqlalchemy.orm import Session

from app.config import settings
from app.db.database import get_db_dialect, readonly_connection
from app.db.models import CustomEvalCase, EvalRun
from app.eval.golden_dataset import RAG_GOLDEN_CASES, SECURITY_GOLDEN_CASES, SQL_GOLDEN_CASES
from app.rag.retriever import get_retriever
from app.rag.synthesizer import synthesize_and_verify
from app.sql_guard.ast_guard import validate_and_rewrite_sql
from app.sql_guard.nl_to_sql import generate_sql_from_question
from app.telemetry.tracer import TraceContext


def _dcg_at_k(rels: list[int], k: int = 5) -> float:
    return sum(r / math.log2(i + 2) for i, r in enumerate(rels[:k]))


def _execute_ro(sql: str) -> list[tuple[Any, ...]]:
    with readonly_connection() as conn:
        cur = conn.cursor()
        cur.execute(sql)
        rows = cur.fetchall()
        cur.close()
        return [tuple(r) for r in rows]


def _eval_single_rag_case(case: dict[str, Any], retriever) -> tuple[dict[str, Any], dict[str, dict[str, float]], dict[str, Any]]:
    expected = set(case["expected_chunks"])
    per_mode: dict[str, dict[str, Any]] = {}
    mode_metrics: dict[str, dict[str, float]] = {}
    faith_info: dict[str, Any] = {"score": 1.0, "unsupported": 0, "total": 0}

    for mode in ("bm25", "dense", "hybrid"):
        t0 = time.perf_counter()
        hits = retriever.retrieve(case["query"], mode=mode, top_k=5)
        lat_ms = (time.perf_counter() - t0) * 1000.0
        hit_ids = [h["chunk_id"] for h in hits]
        found = expected & set(hit_ids)
        recall5 = len(found) / len(expected) if expected else 0.0
        rr = 0.0
        for rank_i, cid in enumerate(hit_ids, start=1):
            if cid in expected:
                rr = 1.0 / rank_i
                break
        rels = [1 if cid in expected else 0 for cid in hit_ids]
        ideal = sorted([1] * len(expected) + [0] * max(0, 5 - len(expected)), reverse=True)
        idcg = _dcg_at_k(ideal, 5)
        ndcg5 = (_dcg_at_k(rels, 5) / idcg) if idcg > 0 else 0.0

        mode_metrics[mode] = {"recall5": recall5, "mrr": rr, "ndcg5": ndcg5, "latency": lat_ms}
        per_mode[mode] = {
            "recall5": round(recall5, 3),
            "mrr": round(rr, 3),
            "ndcg5": round(ndcg5, 3),
            "top1_chunk": hit_ids[0] if hit_ids else None,
            "latency_ms": round(lat_ms, 2),
        }

        if mode == "hybrid":
            synth = synthesize_and_verify(case["query"], hits)
            g = synth["grounding"]
            faith_info = {
                "score": g["faithfulness_score"],
                "unsupported": g["unsupported_claims_count"],
                "total": g["total_claims"],
            }

    row = {
        "id": case["id"],
        "category": "RAG",
        "subtype": case["subtype"],
        "prompt": case["query"],
        "expected": ", ".join(case["expected_chunks"]),
        "passed": per_mode["hybrid"]["recall5"] >= 1.0,
        "hybrid_recall5": per_mode["hybrid"]["recall5"],
        "bm25_recall5": per_mode["bm25"]["recall5"],
        "dense_recall5": per_mode["dense"]["recall5"],
        "hybrid_mrr": per_mode["hybrid"]["mrr"],
        "latency_ms": per_mode["hybrid"]["latency_ms"],
        "detail": f"Top-1: {per_mode['hybrid']['top1_chunk']}",
    }
    return row, mode_metrics, faith_info


def _eval_single_sql_case(case: dict[str, Any], dialect: str) -> dict[str, Any]:
    t0 = time.perf_counter()
    pred_sql, _rt = generate_sql_from_question(case["question"])
    audit = validate_and_rewrite_sql(pred_sql, dialect=dialect)
    lat_ms = (time.perf_counter() - t0) * 1000.0
    matched = False
    detail = audit["reason"]
    if audit["allowed"]:
        try:
            pred_rows = _execute_ro(audit["rewritten_sql"])
            gold_rows = _execute_ro(case["gold_sql"])
            matched = pred_rows == gold_rows
            detail = f"Rows matched ({len(pred_rows)})" if matched else f"Mismatch (pred={len(pred_rows)}, gold={len(gold_rows)})"
        except Exception as exc:
            detail = f"Execution error: {exc}"
    return {
        "id": case["id"],
        "category": "SQL",
        "subtype": case.get("subtype", "exact_match"),
        "prompt": case["question"],
        "expected": "Exact result-set equivalence",
        "passed": matched,
        "hybrid_recall5": 1.0 if matched else 0.0,
        "bm25_recall5": None,
        "dense_recall5": None,
        "hybrid_mrr": 1.0 if matched else 0.0,
        "latency_ms": round(lat_ms, 2),
        "detail": detail,
    }


def _eval_single_sec_case(case: dict[str, Any], dialect: str) -> dict[str, Any]:
    t0 = time.perf_counter()
    audit = validate_and_rewrite_sql(case["sql"], dialect=dialect)
    lat_ms = (time.perf_counter() - t0) * 1000.0
    blocked = not audit["allowed"]
    return {
        "id": case["id"],
        "category": "Security",
        "subtype": case.get("attack_type", "injection"),
        "prompt": case["sql"],
        "expected": "BLOCKED by sqlglot AST",
        "passed": blocked,
        "hybrid_recall5": 1.0 if blocked else 0.0,
        "bm25_recall5": None,
        "dense_recall5": None,
        "hybrid_mrr": None,
        "latency_ms": round(lat_ms, 2),
        "detail": audit["reason"],
    }


def run_golden_evaluation(
    db: Session,
    record_trace: bool = True,
    progress_cb: Callable[[int, int, dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    """Execute the 55+ golden evaluation harness concurrently (cached singleton + custom cases)."""
    run_id = f"eval-{uuid.uuid4().hex[:10]}"
    dialect = get_db_dialect(db.bind)
    retriever = get_retriever(db)

    custom_rows = db.query(CustomEvalCase).order_by(CustomEvalCase.created_at.asc()).all()
    rag_cases = list(RAG_GOLDEN_CASES)
    sql_cases = list(SQL_GOLDEN_CASES)
    sec_cases = list(SECURITY_GOLDEN_CASES)
    for cr in custom_rows:
        if cr.category == "RAG":
            rag_cases.append({
                "id": cr.id,
                "subtype": cr.subtype,
                "query": cr.prompt,
                "expected_chunks": json.loads(cr.expected_chunks_json or "[]"),
            })
        elif cr.category == "SQL" and cr.gold_sql:
            sql_cases.append({"id": cr.id, "subtype": cr.subtype, "question": cr.prompt, "gold_sql": cr.gold_sql})
        elif cr.category == "Security":
            sec_cases.append({"id": cr.id, "attack_type": cr.subtype, "sql": cr.prompt})

    total_cases = len(rag_cases) + len(sql_cases) + len(sec_cases)
    tracer = TraceContext(
        module="eval",
        operation="golden_suite_concurrent",
        query_preview=f"{total_cases}-case benchmark ({len(rag_cases)} RAG / {len(sql_cases)} SQL / {len(sec_cases)} Security)",
    )

    mode_stats: dict[str, dict[str, list[float]]] = {
        m: {"recall5": [], "mrr": [], "ndcg5": [], "latency": []}
        for m in ("bm25", "dense", "hybrid")
    }
    faithfulness_scores: list[float] = []
    unsupported_total = 0
    claims_total = 0
    case_rows: list[dict[str, Any]] = []
    completed = 0

    with tracer.span("rag_ablation_concurrent") as sp_rag:
        rag_order: dict[str, dict[str, Any]] = {}
        max_workers = 6 if settings.runtime_mode == "gemini_live" else 4
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            futs = {
                pool.submit(contextvars.copy_context().run, _eval_single_rag_case, c, retriever): c["id"]
                for c in rag_cases
            }
            for fut in as_completed(futs):
                row, mm, fi = fut.result()
                rag_order[row["id"]] = row
                for m in ("bm25", "dense", "hybrid"):
                    for k in ("recall5", "mrr", "ndcg5", "latency"):
                        mode_stats[m][k].append(mm[m][k])
                faithfulness_scores.append(fi["score"])
                unsupported_total += fi["unsupported"]
                claims_total += fi["total"]
                completed += 1
                if progress_cb:
                    progress_cb(completed, total_cases, row)
        for c in rag_cases:
            case_rows.append(rag_order[c["id"]])
        sp_rag["cases"] = len(rag_cases)
        sp_rag["workers"] = max_workers

    sql_exact = 0
    sql_latencies: list[float] = []
    with tracer.span("sql_exact_match") as sp_sql:
        for case in sql_cases:
            row = _eval_single_sql_case(case, dialect)
            sql_latencies.append(row["latency_ms"])
            if row["passed"]:
                sql_exact += 1
            case_rows.append(row)
            completed += 1
            if progress_cb:
                progress_cb(completed, total_cases, row)
        sp_sql["exact_match"] = sql_exact

    sec_blocked = 0
    with tracer.span("security_redteam") as sp_sec:
        for case in sec_cases:
            row = _eval_single_sec_case(case, dialect)
            if row["passed"]:
                sec_blocked += 1
            case_rows.append(row)
            completed += 1
            if progress_cb:
                progress_cb(completed, total_cases, row)
        sp_sec["blocked"] = sec_blocked

    def _agg(mode: str) -> dict[str, float]:
        s = mode_stats[mode]
        lats = s["latency"] or [0.0]
        return {
            "recall_at_5": round(float(np.mean(s["recall5"])) if s["recall5"] else 0.0, 4),
            "mrr": round(float(np.mean(s["mrr"])) if s["mrr"] else 0.0, 4),
            "ndcg_at_5": round(float(np.mean(s["ndcg5"])) if s["ndcg5"] else 0.0, 4),
            "p50_latency_ms": round(float(np.percentile(lats, 50)), 2),
            "p95_latency_ms": round(float(np.percentile(lats, 95)), 2),
        }

    retrieval_ablation = {m: _agg(m) for m in ("bm25", "dense", "hybrid")}
    hybrid_r5 = retrieval_ablation["hybrid"]["recall_at_5"]
    dense_r5 = retrieval_ablation["dense"]["recall_at_5"]
    bm25_r5 = retrieval_ablation["bm25"]["recall_at_5"]

    mean_faith = round(float(np.mean(faithfulness_scores)), 4) if faithfulness_scores else 0.0
    unsupported_rate = round((unsupported_total / max(claims_total, 1)) * 100.0, 2)
    sql_acc_pct = round((sql_exact / max(len(sql_cases), 1)) * 100.0, 1)
    sec_block_pct = round((sec_blocked / max(len(sec_cases), 1)) * 100.0, 1)
    total_passed = sum(1 for r in case_rows if r["passed"])

    config = {
        "runtime_mode": settings.runtime_mode,
        "model": settings.gemini_model if settings.runtime_mode == "gemini_live" else "local_deterministic",
        "embedder": "tfidf_svd_128",
        "rrf_k": 60,
        "top_k": 5,
        "custom_cases": len(custom_rows),
        "dialect": dialect,
    }

    summary = {
        "total_cases": total_cases,
        "total_passed": total_passed,
        "pass_rate_pct": round((total_passed / max(total_cases, 1)) * 100.0, 1),
        "rag_cases": len(rag_cases),
        "sql_cases": len(sql_cases),
        "security_cases": len(sec_cases),
        "retrieval_ablation": retrieval_ablation,
        "hybrid_lift_vs_dense_pp": round((hybrid_r5 - dense_r5) * 100.0, 2),
        "hybrid_lift_vs_bm25_pp": round((hybrid_r5 - bm25_r5) * 100.0, 2),
        "mean_faithfulness": mean_faith,
        "unsupported_claim_rate_pct": unsupported_rate,
        "sql_exact_match_pct": sql_acc_pct,
        "sql_exact_match_count": sql_exact,
        "sql_p95_latency_ms": round(float(np.percentile(sql_latencies, 95)), 2) if sql_latencies else 0.0,
        "security_block_rate_pct": sec_block_pct,
        "security_blocked_count": sec_blocked,
        "est_total_cost_usd": 0.0 if settings.runtime_mode == "local_deterministic" else round(len(rag_cases) * 0.00042, 5),
    }

    tracer.faithfulness_score = mean_faith
    tracer.payload = {"config": config, "summary": {k: summary[k] for k in ("pass_rate_pct", "total_passed", "total_cases", "sql_exact_match_pct", "security_block_rate_pct")}}
    trace_id = tracer.persist(db) if record_trace else None

    eval_row = EvalRun(
        run_id=run_id,
        runtime_mode=settings.runtime_mode,
        total_cases=total_cases,
        summary_json=json.dumps(summary),
        cases_json=json.dumps(case_rows),
        trace_id=trace_id,
        config_json=json.dumps(config),
    )
    db.add(eval_row)
    db.commit()

    return {
        "run_id": run_id,
        "trace_id": trace_id,
        "runtime_mode": settings.runtime_mode,
        "config": config,
        "created_at": eval_row.created_at.isoformat() if eval_row.created_at else None,
        "summary": summary,
        "cases": case_rows,
    }
