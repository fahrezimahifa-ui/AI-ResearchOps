from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.database import SessionLocal, init_db
from app.db.models import Filing, FilingChunk, FinancialStatement, Issuer
from app.db.seed_corpus import seed_database
from app.eval.golden_dataset import RAG_GOLDEN_CASES, SECURITY_GOLDEN_CASES, SQL_GOLDEN_CASES
from app.eval.runner import run_golden_evaluation
from app.main import app
from app.quant.event_study import compute_event_study
from app.rag.retriever import HybridRetriever
from app.rag.synthesizer import verify_claim_grounding
from app.sql_guard.ast_guard import validate_and_rewrite_sql


@pytest.fixture(scope="module")
def client():
    init_db()
    with SessionLocal() as db:
        seed_database(db)
    with TestClient(app) as tc:
        yield tc


def test_corpus_seed_counts(client):
    with SessionLocal() as db:
        assert db.query(Issuer).count() == 12
        assert db.query(Issuer).filter(Issuer.market == "US").count() == 6
        assert db.query(Issuer).filter(Issuer.market == "IDX").count() == 6
        assert db.query(FinancialStatement).count() == 36
        assert db.query(Filing).count() == 24
        assert db.query(FilingChunk).count() == 120


def test_health_and_overview_endpoints(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["issuers"] == 12
    assert body["filing_chunks"] == 120

    ov = client.get("/api/overview")
    assert ov.status_code == 200
    assert ov.json()["corpus"]["filings"] == 24
    assert ov.json()["latest_eval"]["total_cases"] == 55


def test_rag_hybrid_matches_or_beats_baselines(client):
    with SessionLocal() as db:
        retriever = HybridRetriever(db)
        recalls = {"bm25": [], "dense": [], "hybrid": []}
        for case in RAG_GOLDEN_CASES:
            expected = set(case["expected_chunks"])
            for mode in ("bm25", "dense", "hybrid"):
                hits = retriever.retrieve(case["query"], mode=mode, top_k=5)
                found = expected & {h["chunk_id"] for h in hits}
                recalls[mode].append(len(found) / len(expected))
        mean_bm25 = sum(recalls["bm25"]) / len(recalls["bm25"])
        mean_dense = sum(recalls["dense"]) / len(recalls["dense"])
        mean_hybrid = sum(recalls["hybrid"]) / len(recalls["hybrid"])
        assert mean_hybrid >= 0.85
        assert mean_hybrid >= mean_dense
        assert mean_hybrid >= mean_bm25


def test_rag_query_api_and_citations(client):
    res = client.post(
        "/api/rag/query",
        json={"query": "What was BBCA.JK FY2025 ROE and NPL ratio?", "mode": "hybrid", "top_k": 5},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["trace_id"]
    assert len(data["retrieved_chunks"]) == 5
    assert data["grounding"]["faithfulness_score"] >= 0.8
    assert data["grounding"]["citation_coverage_pct"] == 100.0
    assert "[BBCA.JK" in data["answer"]


def test_rag_multi_issuer_comparison_covers_both_tickers(client):
    res = client.post(
        "/api/rag/query",
        json={
            "query": "Compare BBCA.JK FY2025 CASA ratio and NPL discipline with JPM credit caution",
            "mode": "hybrid",
            "top_k": 5,
        },
    )
    assert res.status_code == 200
    data = res.json()
    memo_tickers = {c["ticker"] for c in data["grounding"]["claims"]}
    assert "BBCA.JK" in memo_tickers
    assert "JPM" in memo_tickers


def test_grounding_verifier_catches_unsupported_claim():
    chunks = {
        "c1": {
            "chunk_id": "c1",
            "ticker": "BBCA.JK",
            "fiscal_period": "FY2025",
            "section": "MD&A",
            "content": "BBCA.JK achieved net income of $3.81B and ROE of 22.1% with NPL of 1.7%.",
        }
    }
    res = verify_claim_grounding(
        [
            {"text": "BBCA.JK achieved ROE of 22.1% and net income of $3.81B.", "chunk_id": "c1"},
            {"text": "BBCA.JK reported aerospace revenue of $98.4B and launched 14 satellites.", "chunk_id": "c1"},
        ],
        chunks,
    )
    assert res["claims"][0]["status"] == "GROUNDED"
    assert res["claims"][1]["status"] == "UNSUPPORTED"
    assert res["unsupported_claims_count"] == 1


@pytest.mark.parametrize("case", SECURITY_GOLDEN_CASES, ids=[c["id"] for c in SECURITY_GOLDEN_CASES])
def test_ast_guard_blocks_all_adversarial_sql(case):
    audit = validate_and_rewrite_sql(case["sql"], dialect="sqlite")
    assert audit["allowed"] is False
    assert audit["verdict"] == "BLOCKED"
    if case["id"] == "SEC-02":
        assert audit["limit_injected"] is False


def test_ast_guard_injects_limit_and_caps_high_limit():
    unbounded = validate_and_rewrite_sql("SELECT ticker, roe_pct FROM financial_statements", dialect="sqlite")
    assert unbounded["allowed"] is True
    assert unbounded["limit_injected"] is True
    assert "LIMIT 100" in unbounded["rewritten_sql"].upper()

    excessive = validate_and_rewrite_sql("SELECT ticker FROM issuers LIMIT 5000", dialect="sqlite")
    assert excessive["allowed"] is True
    assert excessive["limit_injected"] is True
    assert "LIMIT 100" in excessive["rewritten_sql"].upper()


def test_sql_api_blocks_attack_and_allows_safe_query(client):
    blocked = client.post("/api/sql/query", json={"raw_sql": "DROP TABLE issuers;"})
    assert blocked.status_code == 200
    assert blocked.json()["ast_audit"]["verdict"] == "BLOCKED"
    assert blocked.json()["executed"] is False

    ok = client.post(
        "/api/sql/query",
        json={"question": "Which Indonesian banks have the highest ROE and dividend yield in FY2025?"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["ast_audit"]["verdict"] == "ALLOWED"
    assert body["executed"] is True
    assert body["row_count"] == 3
    assert body["rows"][0]["ticker"] == "BBCA.JK"


def test_full_55_case_eval_harness(client):
    assert len(RAG_GOLDEN_CASES) + len(SQL_GOLDEN_CASES) + len(SECURITY_GOLDEN_CASES) == 55
    with SessionLocal() as db:
        result = run_golden_evaluation(db, record_trace=True)
    summary = result["summary"]
    assert summary["total_cases"] == 55
    assert summary["sql_exact_match_pct"] == 100.0
    assert summary["security_block_rate_pct"] == 100.0
    assert summary["retrieval_ablation"]["hybrid"]["recall_at_5"] >= summary["retrieval_ablation"]["dense"]["recall_at_5"]
    assert summary["retrieval_ablation"]["hybrid"]["recall_at_5"] >= summary["retrieval_ablation"]["bm25"]["recall_at_5"]


def test_event_study_statistical_invariants(client):
    with SessionLocal() as db:
        study = compute_event_study(db, market="ALL", window="5d")
    assert study["n_filings"] == 24
    st = study["stats"]
    assert -1.0 <= st["pearson_r"] <= 1.0
    assert st["pearson_r"] > 0.3
    assert st["ols_p_value"] < 0.05
    assert st["long_short_spread_pct"] > 0.0
    assert len(study["trajectory"]) == 22

    # Check API filters
    idx_res = client.get("/api/event-study?market=IDX&window=20d")
    assert idx_res.status_code == 200
    assert idx_res.json()["n_filings"] == 12


def test_trace_waterfall_and_detail(client):
    listing = client.get("/api/traces")
    assert listing.status_code == 200
    traces = listing.json()["traces"]
    assert len(traces) >= 4
    tid = traces[0]["trace_id"]
    detail = client.get(f"/api/traces/{tid}")
    assert detail.status_code == 200
    assert len(detail.json()["spans"]) >= 2


@pytest.mark.parametrize("dataset", ["financials", "event_study", "eval_cases", "traces"])
def test_csv_exports(client, dataset):
    res = client.get(f"/api/exports/{dataset}.csv")
    assert res.status_code == 200
    assert "text/csv" in res.headers["content-type"]
    lines = res.text.strip().splitlines()
    assert len(lines) >= 2
