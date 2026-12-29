from __future__ import annotations

import csv
import io
import json
import logging
from contextlib import asynccontextmanager
from typing import Any

import numpy as np
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.config import reset_request_gemini_key, set_request_gemini_key, settings
from app.db.database import SessionLocal, ensure_additive_columns, get_db, get_db_dialect, init_db, readonly_connection
from app.db.models import EvalRun, Filing, FilingChunk, FinancialStatement, Issuer, TraceRun, TraceSpan
from app.db.seed_corpus import seed_database
from app.eval.runner import run_golden_evaluation
from app.quant.event_study import compute_event_study
from app.rag.retriever import get_retriever
from app.rag.synthesizer import synthesize_and_verify
from app.routes_v2 import router as v2_router
from app.security import SecurityHeadersAndBodyLimitMiddleware, csv_safe_cell, enforce_rate_limit
from app.sql_guard.ast_guard import ALLOWLISTED_TABLES, validate_and_rewrite_sql
from app.sql_guard.nl_to_sql import RED_TEAM_PRESETS, SAMPLE_QUESTIONS, SCHEMA_DESCRIPTION, generate_sql_from_question
from app.telemetry.tracer import TraceContext

logger = logging.getLogger("airesearchops.api")


def _ensure_additive_columns() -> None:
    ensure_additive_columns()


def _bootstrap_initial_telemetry(db: Session) -> None:
    if db.query(TraceRun).count() > 0 and db.query(EvalRun).count() > 0:
        return
    # Run 1 representative RAG trace
    if db.query(TraceRun).count() == 0:
        retriever = get_retriever(db)
        q1 = "Compare BBCA.JK FY2025 CASA ratio and NPL discipline with JPM credit caution"
        tr1 = TraceContext("rag", "hybrid_query", q1)
        with tr1.span("hybrid_retrieval_rrf", attributes={"mode": "hybrid", "top_k": 5}):
            hits = retriever.retrieve(q1, mode="hybrid", top_k=5)
        with tr1.span("synthesis_and_grounding_judge"):
            synth = synthesize_and_verify(q1, hits)
        tr1.add_cost(synth["input_tokens"], synth["output_tokens"])
        tr1.faithfulness_score = synth["grounding"]["faithfulness_score"]
        tr1.persist(db)

        # 1 safe SQL trace
        q2 = "Which Indonesian banks have the highest ROE and dividend yield in FY2025?"
        tr2 = TraceContext("sql", "governed_nl_to_sql", q2)
        with tr2.span("nl_to_sql_translation"):
            sql_txt, _ = generate_sql_from_question(q2)
        with tr2.span("sqlglot_ast_guard") as sp:
            audit = validate_and_rewrite_sql(sql_txt, dialect=get_db_dialect(db.bind))
            sp["verdict"] = audit["verdict"]
        with tr2.span("readonly_db_exec"):
            with readonly_connection() as conn:
                cur = conn.cursor()
                cur.execute(audit["rewritten_sql"])
                _ = cur.fetchall()
                cur.close()
        tr2.persist(db)

        # 1 blocked SQL injection trace
        q3 = "SELECT ticker FROM issuers; DELETE FROM financial_statements;"
        tr3 = TraceContext("sql", "ast_guard_block", q3)
        tr3.status = "BLOCKED"
        with tr3.span("sqlglot_ast_guard") as sp:
            audit3 = validate_and_rewrite_sql(q3, dialect=get_db_dialect(db.bind))
            sp["verdict"] = audit3["verdict"]
            sp["reason"] = audit3["reason"]
            sp["_span_status"] = "BLOCKED"
        tr3.persist(db)

        # 1 Event study trace
        tr4 = TraceContext("quant", "event_study_ols", "ALL filings | 5d CAR vs LM sentiment polarity")
        with tr4.span("loughran_mcdonald_ols_terciles"):
            _ = compute_event_study(db, market="ALL", window="5d")
        tr4.persist(db)

    if db.query(EvalRun).count() == 0:
        run_golden_evaluation(db, record_trace=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    _ensure_additive_columns()
    with SessionLocal() as db:
        seed_database(db)
        _bootstrap_initial_telemetry(db)
        # Warm cached retriever singleton once at boot
        _ = get_retriever(db)
    yield


app = FastAPI(
    title="AI-ResearchOps API",
    version="1.0.0",
    description="Governed Financial RAG, sqlglot Text-to-SQL, Automated Eval Harness, OTel Trace Waterfall & Filing Event Study API.",
    lifespan=lifespan,
    docs_url=None if settings.disable_docs else "/docs",
    redoc_url=None if settings.disable_docs else "/redoc",
    openapi_url=None if settings.disable_docs else "/openapi.json",
)

app.add_middleware(GZipMiddleware, minimum_size=512)
app.add_middleware(SecurityHeadersAndBodyLimitMiddleware)


@app.middleware("http")
async def _byok_gemini_header_middleware(request: Request, call_next):
    # Ephemeral request-scoped BYOK key: never logged or persisted to disk/DB
    hdr_key = request.headers.get("x-gemini-api-key")
    tok = set_request_gemini_key(hdr_key)
    try:
        return await call_next(request)
    finally:
        reset_request_gemini_key(tok)


cors_kwargs: dict[str, Any] = {
    "allow_origins": settings.parsed_cors_origins,
    "allow_credentials": False,
    "allow_methods": ["GET", "POST", "DELETE", "OPTIONS"],
    "allow_headers": ["Content-Type", "Accept", "X-Gemini-Api-Key"],
}
if settings.cors_origin_regex:
    cors_kwargs["allow_origin_regex"] = settings.cors_origin_regex
app.add_middleware(CORSMiddleware, **cors_kwargs)
app.include_router(v2_router)


@app.exception_handler(Exception)
async def _unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled AI-ResearchOps API exception: %s", exc)
    return JSONResponse(status_code=500, content={"detail": "Internal server error."})


class RagQueryRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=600)
    mode: str = Field(default="hybrid", pattern="^(hybrid|bm25|dense)$")
    ticker: str | None = Field(default=None, max_length=16, pattern=r"^[A-Za-z0-9._-]{1,16}$")
    market: str | None = Field(default=None, pattern="^(ALL|US|IDX|all|us|idx)$")
    top_k: int = Field(default=5, ge=1, le=10)
    hallucination_stress_test: bool = False


class SqlQueryRequest(BaseModel):
    question: str | None = Field(default=None, max_length=500)
    raw_sql: str | None = Field(default=None, max_length=2000)
    execute: bool = True


def _serialize_trace(run: TraceRun, include_spans: bool = False, db: Session | None = None) -> dict[str, Any]:
    data = {
        "trace_id": run.trace_id,
        "module": run.module,
        "operation": run.operation,
        "query_preview": run.query_preview,
        "runtime_mode": run.runtime_mode,
        "status": run.status,
        "total_latency_ms": run.total_latency_ms,
        "input_tokens": run.input_tokens,
        "output_tokens": run.output_tokens,
        "est_cost_usd": run.est_cost_usd,
        "faithfulness_score": run.faithfulness_score,
        "payload": json.loads(run.payload_json) if include_spans and run.payload_json else None,
        "created_at": run.created_at.isoformat() if run.created_at else None,
    }
    if include_spans and db is not None:
        spans = (
            db.query(TraceSpan)
            .filter(TraceSpan.trace_id == run.trace_id)
            .order_by(TraceSpan.start_offset_ms.asc())
            .all()
        )
        data["spans"] = [
            {
                "span_id": s.span_id,
                "parent_span_id": s.parent_span_id,
                "name": s.name,
                "start_offset_ms": s.start_offset_ms,
                "duration_ms": s.duration_ms,
                "status": s.status,
                "attributes": json.loads(s.attributes_json or "{}"),
            }
            for s in spans
        ]
    return data


def _fast_corpus_counts(db: Session) -> dict[str, int]:
    row = db.execute(
        text(
            "SELECT "
            "(SELECT COUNT(*) FROM issuers), "
            "(SELECT COUNT(*) FROM issuers WHERE market = 'US'), "
            "(SELECT COUNT(*) FROM issuers WHERE market = 'IDX'), "
            "(SELECT COUNT(*) FROM financial_statements), "
            "(SELECT COUNT(*) FROM filings), "
            "(SELECT COUNT(*) FROM filing_chunks), "
            "(SELECT COUNT(*) FROM trace_runs), "
            "(SELECT COUNT(*) FROM eval_runs)"
        )
    ).one()
    return {
        "issuers": int(row[0] or 0),
        "us_issuers": int(row[1] or 0),
        "idx_issuers": int(row[2] or 0),
        "financial_statements": int(row[3] or 0),
        "filings": int(row[4] or 0),
        "filing_chunks": int(row[5] or 0),
        "traces": int(row[6] or 0),
        "eval_runs": int(row[7] or 0),
    }


@app.get("/api/health")
def health(db: Session = Depends(get_db)) -> dict[str, Any]:
    counts = _fast_corpus_counts(db)
    return {
        "status": "ok",
        "service": "AI-ResearchOps",
        "runtime_mode": settings.runtime_mode,
        "db_dialect": get_db_dialect(db.bind),
        "issuers": counts["issuers"],
        "financial_statements": counts["financial_statements"],
        "filings": counts["filings"],
        "filing_chunks": counts["filing_chunks"],
        "traces": counts["traces"],
        "eval_runs": counts["eval_runs"],
    }


def _bounded_trace_summary(db: Session) -> dict[str, Any]:
    agg = db.execute(
        text(
            "SELECT COUNT(*), "
            "SUM(CASE WHEN status = 'BLOCKED' THEN 1 ELSE 0 END), "
            "AVG(faithfulness_score), "
            "COALESCE(SUM(est_cost_usd), 0.0) "
            "FROM trace_runs"
        )
    ).one()
    total = int(agg[0] or 0)
    blocked = int(agg[1] or 0)
    avg_faith = float(agg[2] or 0.0)
    sum_cost = float(agg[3] or 0.0)
    recent_lats = [
        float(r[0])
        for r in db.query(TraceRun.total_latency_ms).order_by(TraceRun.created_at.desc()).limit(200).all()
    ] or [0.0]
    return {
        "total_traces": total,
        "p50_latency_ms": round(float(np.percentile(recent_lats, 50)), 2),
        "p95_latency_ms": round(float(np.percentile(recent_lats, 95)), 2),
        "avg_faithfulness": round(avg_faith, 4),
        "cumulative_cost_usd": round(sum_cost, 6),
        "blocked_unsafe_sql": blocked,
        "blocked_count": blocked,
    }


@app.get("/api/overview")
def overview(db: Session = Depends(get_db)) -> dict[str, Any]:
    counts = _fast_corpus_counts(db)
    summary = _bounded_trace_summary(db)
    latest_eval = db.query(EvalRun).order_by(EvalRun.created_at.desc()).first()
    eval_summary = json.loads(latest_eval.summary_json) if latest_eval else None

    return {
        "runtime_mode": settings.runtime_mode,
        "db_dialect": get_db_dialect(db.bind),
        "corpus": {
            "issuers": counts["issuers"],
            "us_issuers": counts["us_issuers"],
            "idx_issuers": counts["idx_issuers"],
            "financial_statements": counts["financial_statements"],
            "filings": counts["filings"],
            "filing_chunks": counts["filing_chunks"],
        },
        "telemetry": {
            k: summary[k]
            for k in ("total_traces", "p50_latency_ms", "p95_latency_ms", "avg_faithfulness", "cumulative_cost_usd", "blocked_unsafe_sql")
        },
        "latest_eval": eval_summary,
    }


@app.get("/api/filings")
def list_filings(
    market: str | None = Query(default=None),
    ticker: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    q = db.query(Filing, Issuer).join(Issuer, Filing.ticker == Issuer.ticker)
    if market and market.upper() in {"US", "IDX"}:
        q = q.filter(Issuer.market == market.upper())
    if ticker:
        q = q.filter(Filing.ticker == ticker.upper())
    rows = q.order_by(Filing.filing_date.desc()).all()
    issuers = db.query(Issuer).order_by(Issuer.market.asc(), Issuer.ticker.asc()).all()
    return {
        "issuers": [
            {
                "ticker": i.ticker,
                "company_name": i.company_name,
                "market": i.market,
                "sector": i.sector,
                "currency": i.currency,
                "market_cap_usd_b": i.market_cap_usd_b,
            }
            for i in issuers
        ],
        "filings": [
            {
                "filing_id": f.filing_id,
                "ticker": f.ticker,
                "company_name": i.company_name,
                "market": i.market,
                "sector": i.sector,
                "fiscal_period": f.fiscal_period,
                "filing_type": f.filing_type,
                "filing_date": f.filing_date,
                "title": f.title,
                "sentiment_polarity": f.sentiment_polarity,
                "uncertainty_index": f.uncertainty_index,
                "car_5d_pct": f.car_5d_pct,
                "car_10d_pct": f.car_10d_pct,
                "car_20d_pct": f.car_20d_pct,
                "source": getattr(f, "source", "seed"),
                "is_synthetic_car": bool(getattr(f, "is_synthetic_car", 1)),
            }
            for f, i in rows
        ],
    }


@app.get("/api/filings/{filing_id}/chunks")
def get_filing_chunks(filing_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    filing = db.get(Filing, filing_id)
    if not filing:
        raise HTTPException(status_code=404, detail="Filing not found.")
    chunks = (
        db.query(FilingChunk)
        .filter(FilingChunk.filing_id == filing_id)
        .order_by(FilingChunk.chunk_id.asc())
        .all()
    )
    return {
        "filing_id": filing.filing_id,
        "ticker": filing.ticker,
        "fiscal_period": filing.fiscal_period,
        "title": filing.title,
        "chunks": [
            {
                "chunk_id": c.chunk_id,
                "section": c.section,
                "page_number": c.page_number,
                "content": c.content,
                "token_count": c.token_count,
                "citation_tag": f"[{c.ticker} {c.fiscal_period} §{c.section} p.{c.page_number}]",
            }
            for c in chunks
        ],
    }


@app.post("/api/rag/query")
def rag_query(req: RagQueryRequest, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    enforce_rate_limit(request, "rag_query", limit=45, window_sec=60)
    tracer = TraceContext("rag", f"{req.mode}_query", req.query)
    retriever = get_retriever(db)

    with tracer.span("tokenize_and_filter", attributes={"market": req.market or "ALL", "ticker": req.ticker or "ALL"}):
        pass

    with tracer.span(
        f"retrieval_{req.mode}",
        attributes={"mode": req.mode, "top_k": req.top_k, "corpus_chunks": retriever.n_docs},
    ) as sp_ret:
        hits, mode_preview, vec_backend = retriever.retrieve_with_compare(
            query=req.query,
            mode=req.mode,
            top_k=req.top_k,
            ticker=req.ticker,
            market=req.market,
            db=db,
        )
        sp_ret["hits_returned"] = len(hits)
        sp_ret["vector_backend"] = vec_backend
        if hits:
            sp_ret["top1_chunk"] = hits[0]["chunk_id"]
            sp_ret["top1_rrf"] = hits[0]["rrf_score"]

    with tracer.span("synthesis_and_grounding_judge") as sp_syn:
        synth = synthesize_and_verify(req.query, hits, hallucination_stress_test=req.hallucination_stress_test)
        g = synth["grounding"]
        sp_syn["runtime_used"] = synth["runtime_used"]
        sp_syn["faithfulness_score"] = g["faithfulness_score"]
        sp_syn["unsupported_claims"] = g["unsupported_claims_count"]
        sp_syn["hallucination_stress_test"] = req.hallucination_stress_test

    tracer.runtime_mode = synth["runtime_used"]
    tracer.add_cost(synth["input_tokens"], synth["output_tokens"])
    tracer.faithfulness_score = g["faithfulness_score"]
    tracer.payload = {
        "prompt": req.query,
        "context_chunks": [h["chunk_id"] for h in hits[:5]],
        "output_preview": synth["answer"][:1600],
        "vector_backend": vec_backend,
        "hallucination_stress_test": req.hallucination_stress_test,
    }
    trace_id = tracer.persist(db)

    return {
        "trace_id": trace_id,
        "query": req.query,
        "mode": req.mode,
        "runtime_used": synth["runtime_used"],
        "vector_backend": vec_backend,
        "answer": synth["answer"],
        "grounding": g,
        "retrieved_chunks": hits,
        "mode_top1_compare": mode_preview,
        "hallucination_stress_test": req.hallucination_stress_test,
        "telemetry": {
            "total_latency_ms": round(sum(s["duration_ms"] for s in tracer._spans), 2),
            "input_tokens": synth["input_tokens"],
            "output_tokens": synth["output_tokens"],
            "est_cost_usd": round(tracer.est_cost_usd, 6),
        },
    }


@app.get("/api/sql/schema")
def sql_schema() -> dict[str, Any]:
    return {
        "allowlisted_tables": sorted(ALLOWLISTED_TABLES),
        "schema": SCHEMA_DESCRIPTION,
        "sample_questions": SAMPLE_QUESTIONS,
        "red_team_presets": RED_TEAM_PRESETS,
    }


@app.post("/api/sql/query")
def sql_query(req: SqlQueryRequest, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    enforce_rate_limit(request, "sql_query", limit=45, window_sec=60)
    if not req.question and not req.raw_sql:
        raise HTTPException(status_code=422, detail="Provide either question or raw_sql.")

    preview = req.raw_sql or req.question or ""
    dialect = get_db_dialect(db.bind)
    tracer = TraceContext("sql", "governed_sql_query", preview)

    generated_sql = req.raw_sql
    runtime_used = settings.runtime_mode
    if not generated_sql:
        with tracer.span("nl_to_sql_translation", attributes={"question_len": len(req.question or "")}) as sp_nl:
            generated_sql, runtime_used = generate_sql_from_question(req.question or "")
            sp_nl["runtime_used"] = runtime_used
            sp_nl["generated_sql_len"] = len(generated_sql)

    with tracer.span("sqlglot_ast_guard", attributes={"dialect": dialect}) as sp_ast:
        audit = validate_and_rewrite_sql(generated_sql, dialect=dialect)
        sp_ast["verdict"] = audit["verdict"]
        sp_ast["statement_type"] = audit["parsed_statement_type"]
        sp_ast["limit_injected"] = audit["limit_injected"]
        if not audit["allowed"]:
            sp_ast["_span_status"] = "BLOCKED"
            sp_ast["block_reason"] = audit["reason"]

    columns: list[str] = []
    rows_out: list[dict[str, Any]] = []
    exec_error: str | None = None

    if audit["allowed"] and req.execute:
        with tracer.span("readonly_db_execution") as sp_ex:
            try:
                with readonly_connection(db.bind) as conn:
                    cur = conn.cursor()
                    cur.execute(audit["rewritten_sql"])
                    columns = [desc[0] for desc in cur.description] if cur.description else []
                    fetched = cur.fetchall()
                    cur.close()
                    rows_out = [dict(zip(columns, row)) for row in fetched]
                    sp_ex["rows_returned"] = len(rows_out)
            except Exception as exc:
                logger.warning("Read-only SQL execution error: %s", exc)
                exec_error = "Query execution failed (invalid column/syntax or execution budget exceeded)."
                sp_ex["error"] = exec_error
                sp_ex["_span_status"] = "ERROR"
                tracer.status = "ERROR"
    elif not audit["allowed"]:
        tracer.status = "BLOCKED"

    tracer.runtime_mode = runtime_used
    tracer.payload = {
        "prompt": req.question or "",
        "sql_input": generated_sql,
        "sql_rewritten": audit["rewritten_sql"],
        "verdict": audit["verdict"],
        "row_count": len(rows_out),
        "output_preview": f"{audit['verdict']} ({len(rows_out)} rows)" if exec_error is None else exec_error,
    }
    trace_id = tracer.persist(db)

    return {
        "trace_id": trace_id,
        "runtime_used": runtime_used,
        "question": req.question,
        "input_sql": generated_sql,
        "ast_audit": audit,
        "executed": audit["allowed"] and req.execute and exec_error is None,
        "execution_error": exec_error,
        "columns": columns,
        "rows": rows_out,
        "row_count": len(rows_out),
    }


@app.get("/api/eval/latest")
def get_latest_eval(db: Session = Depends(get_db)) -> dict[str, Any]:
    latest = db.query(EvalRun).order_by(EvalRun.created_at.desc()).first()
    if not latest:
        return run_golden_evaluation(db, record_trace=True)
    return {
        "run_id": latest.run_id,
        "trace_id": latest.trace_id,
        "runtime_mode": latest.runtime_mode,
        "config": json.loads(latest.config_json) if latest.config_json else None,
        "created_at": latest.created_at.isoformat() if latest.created_at else None,
        "total_cases": latest.total_cases,
        "summary": json.loads(latest.summary_json),
        "cases": json.loads(latest.cases_json),
    }


@app.post("/api/eval/run")
def trigger_eval_run(request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    enforce_rate_limit(request, "eval_run", limit=6, window_sec=60)
    return run_golden_evaluation(db, record_trace=True)


@app.get("/api/traces")
def list_traces(
    module: str | None = Query(default=None),
    limit: int = Query(default=40, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    q = db.query(TraceRun)
    if module and module.lower() in {"rag", "sql", "eval", "quant"}:
        q = q.filter(TraceRun.module == module.lower())
    runs = q.order_by(TraceRun.created_at.desc()).limit(limit).all()
    summary = _bounded_trace_summary(db)
    return {
        "summary": {
            k: summary[k]
            for k in ("total_traces", "p50_latency_ms", "p95_latency_ms", "avg_faithfulness", "cumulative_cost_usd", "blocked_count")
        },
        "traces": [_serialize_trace(r) for r in runs],
    }


@app.get("/api/traces/{trace_id}")
def get_trace_detail(trace_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(TraceRun, trace_id)
    if not run:
        raise HTTPException(status_code=404, detail="Trace not found.")
    return _serialize_trace(run, include_spans=True, db=db)


@app.get("/api/event-study")
def event_study(
    market: str = Query(default="ALL", pattern="^(ALL|US|IDX)$"),
    window: str = Query(default="5d", pattern="^(5d|10d|20d)$"),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    res = compute_event_study(db, market=market, window=window)
    res["is_synthetic_car"] = True
    res["benchmark_disclosure"] = (
        "Abnormal returns (CAR) use deterministic benchmark trajectories paired with real Loughran-McDonald "
        "tone scores computed directly from filing prose (not live exchange prices)."
    )
    return res


ALLOWED_EXPORT_DATASETS: dict[str, str] = {
    "financials": "airesearchops_financials.csv",
    "event_study": "airesearchops_event_study.csv",
    "eval_cases": "airesearchops_eval_cases.csv",
    "traces": "airesearchops_traces.csv",
}


@app.get("/api/exports/{dataset}.csv")
def export_csv(
    dataset: str,
    market: str = Query(default="ALL", pattern="^(ALL|US|IDX)$"),
    window: str = Query(default="5d", pattern="^(5d|10d|20d)$"),
    db: Session = Depends(get_db),
):
    filename = ALLOWED_EXPORT_DATASETS.get(dataset)
    if filename is None:
        raise HTTPException(status_code=404, detail="Unknown export dataset.")

    buf = io.StringIO()
    writer = csv.writer(buf)

    if dataset == "financials":
        rows = (
            db.query(FinancialStatement, Issuer)
            .join(Issuer, FinancialStatement.ticker == Issuer.ticker)
            .order_by(Issuer.market, FinancialStatement.ticker, FinancialStatement.fiscal_year)
            .all()
        )
        writer.writerow([
            "ticker", "company_name", "market", "sector", "fiscal_year", "revenue_usd_m",
            "operating_income_usd_m", "net_income_usd_m", "free_cash_flow_usd_m",
            "total_debt_usd_m", "cash_usd_m", "operating_margin_pct", "roe_pct",
            "pe_ratio", "pb_ratio", "dividend_yield_pct", "revenue_yoy_pct",
        ])
        for s, i in rows:
            writer.writerow([
                csv_safe_cell(s.ticker), csv_safe_cell(i.company_name), csv_safe_cell(i.market), csv_safe_cell(i.sector), s.fiscal_year, s.revenue_usd_m,
                s.operating_income_usd_m, s.net_income_usd_m, s.free_cash_flow_usd_m,
                s.total_debt_usd_m, s.cash_usd_m, s.operating_margin_pct, s.roe_pct,
                s.pe_ratio, s.pb_ratio, s.dividend_yield_pct, s.revenue_yoy_pct,
            ])
    elif dataset == "event_study":
        study = compute_event_study(db, market=market, window=window)
        writer.writerow([
            "filing_id", "ticker", "market", "fiscal_period", "filing_date",
            "sentiment_polarity", "uncertainty_index", "pos_words", "neg_words",
            "car_5d_pct", "car_10d_pct", "car_20d_pct", "tercile",
        ])
        for f in study["filings"]:
            writer.writerow([
                csv_safe_cell(f["filing_id"]), csv_safe_cell(f["ticker"]), csv_safe_cell(f["market"]), csv_safe_cell(f["fiscal_period"]), csv_safe_cell(f["filing_date"]),
                f["sentiment_polarity"], f["uncertainty_index"], f["pos_word_count"], f["neg_word_count"],
                f["car_5d_pct"], f["car_10d_pct"], f["car_20d_pct"], csv_safe_cell(f["tercile"]),
            ])
    elif dataset == "eval_cases":
        latest = db.query(EvalRun).order_by(EvalRun.created_at.desc()).first()
        cases = json.loads(latest.cases_json) if latest else []
        writer.writerow(["id", "category", "subtype", "passed", "hybrid_recall5", "bm25_recall5", "dense_recall5", "latency_ms", "detail"])
        for c in cases:
            writer.writerow([csv_safe_cell(c["id"]), csv_safe_cell(c["category"]), csv_safe_cell(c["subtype"]), c["passed"], c["hybrid_recall5"], c["bm25_recall5"], c["dense_recall5"], c["latency_ms"], csv_safe_cell(c["detail"])])
    elif dataset == "traces":
        runs = db.query(TraceRun).order_by(TraceRun.created_at.desc()).all()
        writer.writerow(["trace_id", "module", "operation", "status", "runtime_mode", "total_latency_ms", "input_tokens", "output_tokens", "est_cost_usd", "faithfulness_score", "created_at"])
        for r in runs:
            writer.writerow([csv_safe_cell(r.trace_id), csv_safe_cell(r.module), csv_safe_cell(r.operation), csv_safe_cell(r.status), csv_safe_cell(r.runtime_mode), r.total_latency_ms, r.input_tokens, r.output_tokens, r.est_cost_usd, r.faithfulness_score, r.created_at])

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
