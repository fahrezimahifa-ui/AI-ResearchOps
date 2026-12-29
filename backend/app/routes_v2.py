from __future__ import annotations

import datetime as dt
import html
import json
import queue
import re
import threading
import uuid
from typing import Any
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.db.database import SessionLocal, get_db, get_db_dialect, readonly_connection
from app.db.embeddings import LocalDenseEmbedder
from app.db.models import CustomEvalCase, EvalRun, Filing, FilingChunk, Issuer, TraceRun, TraceSpan
from app.eval.runner import run_golden_evaluation
from app.quant.lexicon import LM_NEGATIVE, LM_POSITIVE, LM_UNCERTAINTY, score_financial_tone
from app.rag.retriever import get_retriever, invalidate_retriever_cache
from app.rag.synthesizer import synthesize_and_verify
from app.security import enforce_rate_limit
from app.sql_guard.ast_guard import validate_and_rewrite_sql
from app.sql_guard.nl_to_sql import generate_sql_from_question
from app.telemetry.tracer import TraceContext

router = APIRouter()

ALLOWED_EDGAR_HOSTS = frozenset({"www.sec.gov", "data.sec.gov"})
SQL_INTENT_RE = re.compile(
    r"\b(compare|vs\.?|highest|lowest|top|rank|roe|margin|revenue|dividend|fcf|free cash flow|debt|cash|p/e|pe ratio|sector)\b",
    re.IGNORECASE,
)


class RagStreamRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=600)
    mode: str = Field(default="hybrid", pattern="^(hybrid|bm25|dense)$")
    ticker: str | None = Field(default=None, max_length=16, pattern=r"^[A-Za-z0-9._-]{1,16}$")
    market: str | None = Field(default=None, pattern="^(ALL|US|IDX|all|us|idx)$")
    top_k: int = Field(default=5, ge=1, le=10)
    hallucination_stress_test: bool = False


class FilingIngestRequest(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=16, pattern=r"^[A-Za-z0-9._-]+$")
    company_name: str = Field(..., min_length=2, max_length=120)
    market: str = Field(default="US", pattern="^(US|IDX)$")
    sector: str = Field(default="Corporate", min_length=2, max_length=64)
    fiscal_period: str = Field(default="FY2025", min_length=2, max_length=24)
    filing_type: str = Field(default="BYOD Upload", min_length=2, max_length=32)
    title: str = Field(..., min_length=2, max_length=180)
    content: str = Field(..., min_length=60, max_length=180000)


class EdgarIngestRequest(BaseModel):
    url: str = Field(..., min_length=12, max_length=400)
    ticker: str = Field(..., min_length=1, max_length=16, pattern=r"^[A-Za-z0-9._-]+$")
    company_name: str = Field(..., min_length=2, max_length=120)
    fiscal_period: str = Field(default="FY2025", min_length=2, max_length=24)
    title: str = Field(default="SEC EDGAR Filing", min_length=2, max_length=180)


class CustomEvalCaseRequest(BaseModel):
    category: str = Field(..., pattern="^(RAG|SQL|Security)$")
    subtype: str = Field(default="custom", min_length=2, max_length=48)
    prompt: str = Field(..., min_length=4, max_length=600)
    expected_chunks: list[str] = Field(default_factory=list, max_length=10)
    gold_sql: str | None = Field(default=None, max_length=1000)


def _sse_line(event: str, payload: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, default=str)}\n\n"


def _maybe_sql_comparison(query: str, db: Session, tracer: TraceContext) -> dict[str, Any] | None:
    if not SQL_INTENT_RE.search(query):
        return None
    dialect = get_db_dialect(db.bind)
    with tracer.span("unified_sql_comparison") as sp:
        sql_txt, _rt = generate_sql_from_question(query)
        audit = validate_and_rewrite_sql(sql_txt, dialect=dialect)
        sp["verdict"] = audit["verdict"]
        if not audit["allowed"]:
            return None
        try:
            with readonly_connection(db.bind) as conn:
                cur = conn.cursor()
                cur.execute(audit["rewritten_sql"])
                cols = [d[0] for d in cur.description] if cur.description else []
                rows = [dict(zip(cols, r)) for r in cur.fetchall()[:8]]
                cur.close()
                sp["rows"] = len(rows)
                if not rows:
                    return None
                return {
                    "sql": audit["rewritten_sql"],
                    "columns": cols,
                    "rows": rows,
                }
        except Exception as exc:
            sp["error"] = str(exc)[:120]
            return None


@router.post("/api/rag/stream")
def rag_stream(req: RagStreamRequest, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(request, "rag_query", limit=45, window_sec=60)
    # Capture request-scoped Gemini key before entering generator thread
    active_key = settings.effective_gemini_key

    q: queue.Queue[tuple[str, dict[str, Any]] | None] = queue.Queue()

    def _worker():
        from app.config import reset_request_gemini_key, set_request_gemini_key

        tok = set_request_gemini_key(active_key)
        sess = SessionLocal()
        try:
            tracer = TraceContext("rag", f"{req.mode}_stream", req.query)
            q.put(("stage", {"stage": "retrieving", "message": f"Searching corpus via {req.mode.upper()}..."}))

            retriever = get_retriever(sess)
            with tracer.span(
                f"retrieval_{req.mode}",
                attributes={"mode": req.mode, "top_k": req.top_k, "corpus_chunks": retriever.n_docs},
            ) as sp_ret:
                hits, mode_compare, vec_backend = retriever.retrieve_with_compare(
                    query=req.query,
                    mode=req.mode,
                    top_k=req.top_k,
                    ticker=req.ticker,
                    market=req.market,
                    db=sess,
                )
                sp_ret["hits_returned"] = len(hits)
                sp_ret["vector_backend"] = vec_backend
                if hits:
                    sp_ret["top1_chunk"] = hits[0]["chunk_id"]
                    sp_ret["top1_rrf"] = hits[0]["rrf_score"]

            q.put(("stage", {"stage": "sql_lookup", "message": "Checking structured financial statements..."}))
            sql_comp = _maybe_sql_comparison(req.query, sess, tracer)

            q.put(("stage", {"stage": "synthesizing", "message": f"Synthesizing answer ({len(hits)} cited passages)..."}))
            with tracer.span("synthesis_and_grounding_judge") as sp_syn:
                synth = synthesize_and_verify(
                    req.query,
                    hits,
                    hallucination_stress_test=req.hallucination_stress_test,
                )
                g = synth["grounding"]
                sp_syn["runtime_used"] = synth["runtime_used"]
                sp_syn["faithfulness_score"] = g["faithfulness_score"]
                sp_syn["unsupported_claims"] = g["unsupported_claims_count"]
                sp_syn["hallucination_stress_test"] = req.hallucination_stress_test

            q.put(("stage", {"stage": "verifying", "message": "Auditing claim numbers and citations..."}))
            tracer.runtime_mode = synth["runtime_used"]
            tracer.add_cost(synth["input_tokens"], synth["output_tokens"])
            tracer.faithfulness_score = g["faithfulness_score"]
            tracer.payload = {
                "prompt": req.query,
                "context_chunks": [h["chunk_id"] for h in hits[:5]],
                "sql_comparison": sql_comp["sql"] if sql_comp else None,
                "output_preview": synth["answer"][:1600],
                "hallucination_stress_test": req.hallucination_stress_test,
                "vector_backend": vec_backend,
            }
            trace_id = tracer.persist(sess)
            total_ms = round(sum(s["duration_ms"] for s in tracer._spans), 2)

            q.put((
                "done",
                {
                    "trace_id": trace_id,
                    "query": req.query,
                    "mode": req.mode,
                    "runtime_used": synth["runtime_used"],
                    "vector_backend": vec_backend,
                    "answer": synth["answer"],
                    "grounding": g,
                    "retrieved_chunks": hits,
                    "mode_top1_compare": mode_compare,
                    "sql_comparison": sql_comp,
                    "hallucination_stress_test": req.hallucination_stress_test,
                    "telemetry": {
                        "total_latency_ms": total_ms,
                        "input_tokens": synth["input_tokens"],
                        "output_tokens": synth["output_tokens"],
                        "est_cost_usd": round(tracer.est_cost_usd, 6),
                    },
                },
            ))
        except Exception as exc:
            q.put(("error", {"detail": str(exc)[:300]}))
        finally:
            sess.close()
            reset_request_gemini_key(tok)
            q.put(None)

    threading.Thread(target=_worker, daemon=True).start()

    def _gen():
        while True:
            item = q.get()
            if item is None:
                break
            ev, payload = item
            yield _sse_line(ev, payload)

    return StreamingResponse(
        _gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


def _chunk_filing_text(raw_text: str, max_words: int = 240) -> list[tuple[str, int, str]]:
    """Structure-aware chunker preserving Markdown/section headings and synthetic page numbers."""
    lines = [ln.strip() for ln in raw_text.splitlines()]
    chunks: list[tuple[str, int, str]] = []
    cur_section = "Overview"
    buf: list[str] = []
    word_count = 0
    page = 1

    def flush():
        nonlocal buf, word_count, page
        text_block = " ".join(buf).strip()
        if len(text_block) >= 25:
            chunks.append((cur_section[:46], page, text_block))
            page += 1
        buf = []
        word_count = 0

    for ln in lines:
        if not ln:
            if word_count >= int(max_words * 0.7):
                flush()
            continue
        is_heading = ln.startswith("#") or (ln.isupper() and 4 <= len(ln) <= 60)
        if is_heading:
            if buf:
                flush()
            cur_section = ln.lstrip("#").strip(" :|-") or "Section"
            continue
        w = len(ln.split())
        if word_count + w > max_words and buf:
            flush()
        buf.append(ln)
        word_count += w
    if buf:
        flush()
    return chunks or [("Overview", 1, raw_text.strip()[:2400])]


def _persist_ingested_filing(
    db: Session,
    *,
    ticker: str,
    company_name: str,
    market: str,
    sector: str,
    fiscal_period: str,
    filing_type: str,
    title: str,
    content: str,
    source: str,
) -> dict[str, Any]:
    tk = ticker.upper().strip()
    if not db.get(Issuer, tk):
        db.add(
            Issuer(
                ticker=tk,
                company_name=company_name.strip(),
                market=market,
                sector=sector.strip(),
                currency="IDR" if market == "IDX" else "USD",
                market_cap_usd_b=0.0,
            )
        )
        db.flush()

    slug_period = re.sub(r"[^A-Za-z0-9]", "", fiscal_period).upper() or "FY25"
    filing_id = f"{tk}-{slug_period}-{uuid.uuid4().hex[:6].upper()}"
    parsed_chunks = _chunk_filing_text(content)
    tone = score_financial_tone(content)
    today = dt.date.today().isoformat()

    filing = Filing(
        filing_id=filing_id,
        ticker=tk,
        fiscal_period=fiscal_period.strip(),
        filing_type=filing_type.strip(),
        filing_date=today,
        title=title.strip(),
        benchmark_ticker="^JKSE" if market == "IDX" else "SPY",
        benchmark_return_5d_pct=0.0,
        car_5d_pct=0.0,
        car_10d_pct=0.0,
        car_20d_pct=0.0,
        sentiment_polarity=float(tone["sentiment_polarity"]),
        uncertainty_index=float(tone["uncertainty_index"]),
        pos_word_count=int(tone["pos_word_count"]),
        neg_word_count=int(tone["neg_word_count"]),
        unc_word_count=int(tone["unc_word_count"]),
        car_path_json=json.dumps([{"day": d, "car_pct": 0.0} for d in range(-1, 21)]),
        source=source,
        is_synthetic_car=0,
    )
    db.add(filing)
    db.flush()

    existing_texts = [
        f"{c.ticker} {c.fiscal_period} {c.section} {c.content}"
        for c in db.query(FilingChunk).all()
    ]
    new_texts = [f"{tk} {fiscal_period.strip()} {sec} {txt}" for sec, _pg, txt in parsed_chunks]
    embedder = LocalDenseEmbedder()
    all_vecs = embedder.fit_transform(existing_texts + new_texts)
    new_vecs = all_vecs[len(existing_texts):]

    chunk_ids: list[str] = []
    for idx, ((sec, pg, txt), vec) in enumerate(zip(parsed_chunks, new_vecs), start=1):
        cid = f"{filing_id}-C{idx}"
        chunk_ids.append(cid)
        db.add(
            FilingChunk(
                chunk_id=cid,
                filing_id=filing_id,
                ticker=tk,
                fiscal_period=fiscal_period.strip(),
                section=sec,
                page_number=pg,
                content=txt,
                token_count=len(txt.split()),
                embedding_json=json.dumps([round(float(x), 6) for x in vec.tolist()]),
            )
        )
    db.commit()

    # Backfill native pgvector column when running on Postgres
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        for cid, vec in zip(chunk_ids, new_vecs):
            vec_str = "[" + ",".join(f"{float(x):.6f}" for x in vec.tolist()) + "]"
            db.execute(
                text("UPDATE filing_chunks SET embedding_vec = CAST(:vec AS vector) WHERE chunk_id = :cid"),
                {"vec": vec_str, "cid": cid},
            )
        db.commit()

    invalidate_retriever_cache()
    return {
        "filing_id": filing_id,
        "ticker": tk,
        "chunks_created": len(chunk_ids),
        "sentiment_polarity": float(tone["sentiment_polarity"]),
        "uncertainty_index": float(tone["uncertainty_index"]),
        "source": source,
    }


@router.post("/api/filings/ingest")
def ingest_filing(req: FilingIngestRequest, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    enforce_rate_limit(request, "ingest", limit=15, window_sec=60)
    return _persist_ingested_filing(
        db,
        ticker=req.ticker,
        company_name=req.company_name,
        market=req.market,
        sector=req.sector,
        fiscal_period=req.fiscal_period,
        filing_type=req.filing_type,
        title=req.title,
        content=req.content,
        source="byod_upload",
    )


@router.post("/api/filings/ingest-url")
def ingest_edgar_url(req: EdgarIngestRequest, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    enforce_rate_limit(request, "ingest", limit=10, window_sec=60)
    parsed = urlparse(req.url.strip())
    if parsed.scheme != "https" or parsed.hostname not in ALLOWED_EDGAR_HOSTS:
        raise HTTPException(
            status_code=400,
            detail="Only https://www.sec.gov/ or https://data.sec.gov/ URLs are permitted (SSRF allowlist).",
        )
    try:
        import httpx

        resp = httpx.get(
            req.url.strip(),
            headers={"User-Agent": "AI-ResearchOps-Demo researchops@localhost"},
            timeout=10.0,
            follow_redirects=False,
        )
        resp.raise_for_status()
        raw = resp.text[:180000]
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not fetch SEC EDGAR URL: {type(exc).__name__}") from exc

    stripped = html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.S | re.I)))
    cleaned = re.sub(r"\s+", " ", stripped).strip()
    if len(cleaned) < 80:
        raise HTTPException(status_code=422, detail="Fetched document contained insufficient readable text.")

    return _persist_ingested_filing(
        db,
        ticker=req.ticker,
        company_name=req.company_name,
        market="US",
        sector="SEC EDGAR",
        fiscal_period=req.fiscal_period,
        filing_type="EDGAR Import",
        title=req.title,
        content=cleaned,
        source="edgar",
    )


@router.delete("/api/filings/{filing_id}")
def delete_byod_filing(filing_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    filing = db.get(Filing, filing_id)
    if not filing:
        raise HTTPException(status_code=404, detail="Filing not found.")
    if getattr(filing, "source", "seed") == "seed":
        raise HTTPException(status_code=403, detail="Seed corpus filings are protected; only BYOD uploads can be deleted.")
    ticker = filing.ticker
    db.query(FilingChunk).filter(FilingChunk.filing_id == filing_id).delete()
    db.delete(filing)
    db.flush()
    # Clean up orphan BYOD-only issuer rows that have no remaining filings or statements
    from app.db.models import FinancialStatement

    rem_filings = db.query(Filing).filter(Filing.ticker == ticker).count()
    rem_stmts = db.query(FinancialStatement).filter(FinancialStatement.ticker == ticker).count()
    if rem_filings == 0 and rem_stmts == 0:
        iss = db.get(Issuer, ticker)
        if iss is not None:
            db.delete(iss)
    db.commit()
    invalidate_retriever_cache()
    return {"deleted": filing_id}


@router.get("/api/eval/runs")
def list_eval_runs(limit: int = Query(default=20, ge=1, le=50), db: Session = Depends(get_db)) -> dict[str, Any]:
    runs = db.query(EvalRun).order_by(EvalRun.created_at.desc()).limit(limit).all()
    out = []
    for r in runs:
        s = json.loads(r.summary_json)
        cfg = json.loads(r.config_json) if r.config_json else {}
        out.append({
            "run_id": r.run_id,
            "trace_id": r.trace_id,
            "runtime_mode": r.runtime_mode,
            "config": cfg,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "total_cases": r.total_cases,
            "pass_rate_pct": s.get("pass_rate_pct", 0.0),
            "total_passed": s.get("total_passed", 0),
            "hybrid_recall_at_5": s.get("retrieval_ablation", {}).get("hybrid", {}).get("recall_at_5", 0.0),
            "mean_faithfulness": s.get("mean_faithfulness", 0.0),
            "sql_exact_match_pct": s.get("sql_exact_match_pct", 0.0),
            "security_block_rate_pct": s.get("security_block_rate_pct", 0.0),
        })
    return {"runs": out}


@router.get("/api/eval/compare")
def compare_eval_runs(
    base_id: str = Query(...),
    target_id: str = Query(...),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    base = db.get(EvalRun, base_id)
    target = db.get(EvalRun, target_id)
    if not base or not target:
        raise HTTPException(status_code=404, detail="One or both eval runs not found.")
    bs = json.loads(base.summary_json)
    ts = json.loads(target.summary_json)
    bc = {c["id"]: c for c in json.loads(base.cases_json)}
    tc = {c["id"]: c for c in json.loads(target.cases_json)}
    diffs = []
    for cid in sorted(set(bc.keys()) | set(tc.keys())):
        b_row, t_row = bc.get(cid), tc.get(cid)
        if b_row and t_row and b_row["passed"] != t_row["passed"]:
            diffs.append({
                "id": cid,
                "category": t_row["category"],
                "prompt": t_row["prompt"],
                "change": "IMPROVED" if t_row["passed"] else "REGRESSED",
                "base_detail": b_row["detail"],
                "target_detail": t_row["detail"],
            })
        elif not b_row and t_row:
            diffs.append({
                "id": cid,
                "category": t_row["category"],
                "prompt": t_row["prompt"],
                "change": "ADDED",
                "base_detail": "—",
                "target_detail": t_row["detail"],
            })
    return {
        "base_id": base_id,
        "target_id": target_id,
        "deltas": {
            "pass_rate_pp": round(ts["pass_rate_pct"] - bs["pass_rate_pct"], 2),
            "hybrid_recall5_pp": round(
                (ts["retrieval_ablation"]["hybrid"]["recall_at_5"] - bs["retrieval_ablation"]["hybrid"]["recall_at_5"]) * 100.0, 2
            ),
            "faithfulness_pp": round((ts["mean_faithfulness"] - bs["mean_faithfulness"]) * 100.0, 2),
            "sql_exact_pp": round(ts["sql_exact_match_pct"] - bs["sql_exact_match_pct"], 2),
            "security_block_pp": round(ts["security_block_rate_pct"] - bs["security_block_rate_pct"], 2),
        },
        "case_changes": diffs,
    }


@router.post("/api/eval/stream")
def stream_eval_run(request: Request):
    enforce_rate_limit(request, "eval_run", limit=6, window_sec=60)
    active_key = settings.effective_gemini_key
    q: queue.Queue[tuple[str, dict[str, Any]] | None] = queue.Queue()

    def _worker():
        from app.config import reset_request_gemini_key, set_request_gemini_key

        tok = set_request_gemini_key(active_key)
        sess = SessionLocal()
        try:
            def _on_prog(done: int, total: int, row: dict[str, Any]):
                q.put(("progress", {"done": done, "total": total, "pct": round((done / max(total, 1)) * 100, 1), "case_id": row["id"], "passed": row["passed"]}))

            result = run_golden_evaluation(sess, record_trace=True, progress_cb=_on_prog)
            q.put(("done", result))
        except Exception as exc:
            q.put(("error", {"detail": str(exc)[:300]}))
        finally:
            sess.close()
            reset_request_gemini_key(tok)
            q.put(None)

    threading.Thread(target=_worker, daemon=True).start()

    def _gen():
        while True:
            item = q.get()
            if item is None:
                break
            ev, payload = item
            yield _sse_line(ev, payload)

    return StreamingResponse(
        _gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/api/eval/custom-cases")
def list_custom_eval_cases(db: Session = Depends(get_db)) -> dict[str, Any]:
    rows = db.query(CustomEvalCase).order_by(CustomEvalCase.created_at.desc()).all()
    return {
        "cases": [
            {
                "id": r.id,
                "category": r.category,
                "subtype": r.subtype,
                "prompt": r.prompt,
                "expected_chunks": json.loads(r.expected_chunks_json or "[]"),
                "gold_sql": r.gold_sql,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.post("/api/eval/custom-cases")
def add_custom_eval_case(req: CustomEvalCaseRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    if req.category == "SQL" and not (req.gold_sql and req.gold_sql.strip()):
        raise HTTPException(status_code=422, detail="Custom SQL eval cases require gold_sql.")
    cid = f"CUST-{uuid.uuid4().hex[:6].upper()}"
    row = CustomEvalCase(
        id=cid,
        category=req.category,
        subtype=req.subtype,
        prompt=req.prompt.strip(),
        expected_chunks_json=json.dumps(req.expected_chunks),
        gold_sql=req.gold_sql.strip() if req.gold_sql else None,
    )
    db.add(row)
    db.commit()
    return {"id": cid, "category": req.category, "prompt": row.prompt}


@router.delete("/api/eval/custom-cases/{case_id}")
def delete_custom_eval_case(case_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(CustomEvalCase, case_id)
    if not row:
        raise HTTPException(status_code=404, detail="Custom case not found.")
    db.delete(row)
    db.commit()
    return {"deleted": case_id}


@router.get("/api/traces/{trace_id}/otlp")
def export_trace_otlp(trace_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(TraceRun, trace_id)
    if not run:
        raise HTTPException(status_code=404, detail="Trace not found.")
    spans = (
        db.query(TraceSpan)
        .filter(TraceSpan.trace_id == trace_id)
        .order_by(TraceSpan.start_offset_ms.asc())
        .all()
    )
    base_ns = int((run.created_at.timestamp() if run.created_at else 0) * 1e9)
    otlp_spans = []
    for sp in spans:
        attrs = json.loads(sp.attributes_json or "{}")
        start_ns = base_ns + int(sp.start_offset_ms * 1e6)
        end_ns = start_ns + int(sp.duration_ms * 1e6)
        otlp_spans.append({
            "traceId": sp.trace_id,
            "spanId": sp.span_id,
            "parentSpanId": sp.parent_span_id or "",
            "name": sp.name,
            "startTimeUnixNano": str(start_ns),
            "endTimeUnixNano": str(end_ns),
            "status": {"code": 2 if sp.status in {"ERROR", "BLOCKED"} else 1, "message": sp.status},
            "attributes": [{"key": k, "value": {"stringValue": str(v)}} for k, v in attrs.items()],
        })
    return {
        "resourceSpans": [
            {
                "resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "ai-researchops"}}]},
                "scopeSpans": [{"scope": {"name": "airesearchops.tracer", "version": "2.0.0"}, "spans": otlp_spans}],
            }
        ]
    }


@router.get("/api/event-study/filing/{filing_id}/prose")
def get_filing_lexicon_prose(filing_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    filing = db.get(Filing, filing_id)
    if not filing:
        raise HTTPException(status_code=404, detail="Filing not found.")
    chunks = (
        db.query(FilingChunk)
        .filter(FilingChunk.filing_id == filing_id)
        .order_by(FilingChunk.chunk_id.asc())
        .all()
    )
    sections_out = []
    token_re = re.compile(r"([A-Za-z]+|[^A-Za-z]+)")
    for c in chunks:
        parts = []
        for tok in token_re.findall(c.content):
            low = tok.lower()
            if tok.isalpha() and low in LM_POSITIVE:
                parts.append({"text": tok, "tone": "pos"})
            elif tok.isalpha() and low in LM_NEGATIVE:
                parts.append({"text": tok, "tone": "neg"})
            elif tok.isalpha() and low in LM_UNCERTAINTY:
                parts.append({"text": tok, "tone": "unc"})
            else:
                parts.append({"text": tok, "tone": "neu"})
        sections_out.append({"chunk_id": c.chunk_id, "section": c.section, "page_number": c.page_number, "tokens": parts})
    return {
        "filing_id": filing.filing_id,
        "ticker": filing.ticker,
        "fiscal_period": filing.fiscal_period,
        "title": filing.title,
        "sentiment_polarity": filing.sentiment_polarity,
        "uncertainty_index": filing.uncertainty_index,
        "pos_word_count": filing.pos_word_count,
        "neg_word_count": filing.neg_word_count,
        "unc_word_count": filing.unc_word_count,
        "sections": sections_out,
    }
