from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.main import app
from app.rag.retriever import invalidate_retriever_cache
from app.rag.synthesizer import verify_claim_grounding
from app.sql_guard.ast_guard import validate_and_rewrite_sql


def test_retriever_unit_aware_numeric_grounding():
    chunks = {
        "C1": {
            "chunk_id": "C1",
            "ticker": "BBCA.JK",
            "fiscal_period": "FY2025",
            "section": "MD&A",
            "content": "Normalized revenue reached $7.48B while NPL ratio declined to 1.7%.",
        }
    }
    claims = [
        {"text": "BBCA.JK normalized revenue was $7,480M with 170 bps NPL ratio.", "chunk_id": "C1"},
    ]
    res = verify_claim_grounding(claims, chunks)
    assert res["claims"][0]["numeric_verified"] is True
    assert res["unsupported_claims_count"] == 0


def test_sql_guard_allows_union_and_blocks_implicit_cartesian():
    ok = validate_and_rewrite_sql(
        "SELECT ticker FROM issuers WHERE market = 'US' UNION SELECT ticker FROM issuers WHERE market = 'IDX'",
        dialect="sqlite",
    )
    assert ok["allowed"] is True
    assert ok["limit_injected"] is True
    assert ok["was_rewritten"] is True

    bad_union = validate_and_rewrite_sql(
        "SELECT ticker FROM issuers UNION SELECT name FROM sqlite_master",
        dialect="sqlite",
    )
    assert bad_union["allowed"] is False

    bad_cartesian = validate_and_rewrite_sql(
        "SELECT * FROM issuers, financial_statements",
        dialect="sqlite",
    )
    assert bad_cartesian["allowed"] is False
    assert "Cartesian" in bad_cartesian["reason"]


def test_rag_hallucination_stress_test_and_streaming():
    with TestClient(app) as client:
        r = client.post(
            "/api/rag/query",
            json={"query": "BBCA.JK FY2025 CASA ratio", "mode": "hybrid", "hallucination_stress_test": True},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["grounding"]["unsupported_claims_count"] >= 1
        assert body["grounding"]["faithfulness_score"] < 1.0
        assert any(c["status"] == "UNSUPPORTED" for c in body["grounding"]["claims"])

        # Trace stores payload
        td = client.get(f"/api/traces/{body['trace_id']}").json()
        assert td["payload"] is not None
        assert td["payload"]["hallucination_stress_test"] is True

        # OTLP export
        otlp = client.get(f"/api/traces/{body['trace_id']}/otlp")
        assert otlp.status_code == 200
        assert "resourceSpans" in otlp.json()

        # SSE streaming RAG + SQL comparison
        with client.stream(
            "POST",
            "/api/rag/stream",
            json={"query": "Compare BBCA.JK ROE and dividend yield in FY2025", "mode": "hybrid"},
        ) as resp:
            assert resp.status_code == 200
            raw = resp.read().decode("utf-8")
        assert "event: stage" in raw
        assert "event: done" in raw
        assert '"sql_comparison"' in raw


def test_byod_ingest_retrieve_and_delete_plus_ssrf_guard():
    with TestClient(app) as client:
        # SSRF guard blocks arbitrary host
        ssrf = client.post(
            "/api/filings/ingest-url",
            json={"url": "http://169.254.169.254/latest/meta-data/", "ticker": "TEST", "company_name": "Test Corp"},
        )
        assert ssrf.status_code == 400

        # Protect seed filings
        del_seed = client.delete("/api/filings/BBCA.JK-FY2025-AR")
        assert del_seed.status_code == 403

        # Ingest BYOD filing
        ing = client.post(
            "/api/filings/ingest",
            json={
                "ticker": "BYODX",
                "company_name": "BYOD Experimental Labs",
                "market": "US",
                "sector": "Software",
                "fiscal_period": "FY2025",
                "title": "FY2025 Quantum Memo",
                "content": (
                    "# Executive Summary\n"
                    "BYOD Experimental Labs delivered strong expansion with 42.5% recurring revenue growth "
                    "and record operating margin improvement of 18.4% during FY2025 driven by resilient enterprise demand.\n\n"
                    "# Risk Factors\n"
                    "Management flagged cautious uncertainty around potential regulatory delays and tariff headwinds."
                ),
            },
        )
        assert ing.status_code == 200
        fid = ing.json()["filing_id"]
        assert ing.json()["chunks_created"] >= 2

        # Immediately searchable via invalidated singleton retriever
        rag = client.post("/api/rag/query", json={"query": "BYODX 42.5% recurring revenue growth", "ticker": "BYODX"})
        assert rag.status_code == 200
        assert rag.json()["retrieved_chunks"][0]["filing_id"] == fid

        # Delete cleanly
        dl = client.delete(f"/api/filings/{fid}")
        assert dl.status_code == 200
        invalidate_retriever_cache()


def test_eval_runs_compare_custom_cases_and_stream():
    with TestClient(app) as client:
        # Custom case CRUD
        cc = client.post(
            "/api/eval/custom-cases",
            json={"category": "Security", "subtype": "union_exfil", "prompt": "SELECT ticker FROM issuers UNION SELECT sql FROM sqlite_master"},
        )
        assert cc.status_code == 200
        cid = cc.json()["id"]
        assert any(c["id"] == cid for c in client.get("/api/eval/custom-cases").json()["cases"])
        assert client.delete(f"/api/eval/custom-cases/{cid}").status_code == 200

        # List runs & compare
        runs = client.get("/api/eval/runs").json()["runs"]
        assert len(runs) >= 1
        r0 = runs[0]["run_id"]
        cmp_res = client.get(f"/api/eval/compare?base_id={r0}&target_id={r0}")
        assert cmp_res.status_code == 200
        assert cmp_res.json()["deltas"]["pass_rate_pp"] == 0.0

        # Streaming eval SSE
        with client.stream("POST", "/api/eval/stream") as resp:
            assert resp.status_code == 200
            raw = resp.read().decode("utf-8")
        assert "event: progress" in raw
        assert "event: done" in raw


def test_event_study_prose_and_filtered_csv_and_byok_safety():
    with TestClient(app) as client:
        es = client.get("/api/event-study?market=IDX&window=10d").json()
        assert es["is_synthetic_car"] is True
        assert "benchmark_disclosure" in es
        fid = es["filings"][0]["filing_id"]

        prose = client.get(f"/api/event-study/filing/{fid}/prose").json()
        assert len(prose["sections"]) >= 1
        assert any(t["tone"] in {"pos", "neg", "unc"} for s in prose["sections"] for t in s["tokens"])

        csv_resp = client.get("/api/exports/event_study.csv?market=IDX&window=10d")
        assert csv_resp.status_code == 200
        lines = [ln for ln in csv_resp.text.splitlines() if ln.strip()]
        assert len(lines) == es["n_filings"] + 1
        assert all(",IDX," in ln for ln in lines[1:])

        # BYOK key header must not leak in overview or health responses
        fake_key = "AIzaSyFAKE_TEST_SECRET_NEVER_LEAK"
        ov = client.get("/api/overview", headers={"X-Gemini-Api-Key": fake_key})
        assert fake_key not in ov.text
        assert fake_key not in json.dumps(client.get("/api/health").json())
