from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.embeddings import LocalDenseEmbedder
from app.main import app
from app.security import csv_safe_cell
from app.sql_guard.ast_guard import validate_and_rewrite_sql


def test_security_headers_and_cors_allowlist() -> None:
    with TestClient(app) as client:
        res = client.get("/api/health", headers={"Origin": "https://evil-attacker.vercel.app"})
        assert res.status_code == 200
        assert res.headers.get("x-content-type-options") == "nosniff"
        assert res.headers.get("x-frame-options") == "DENY"
        assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
        assert "no-store" in (res.headers.get("cache-control") or "")
        assert "access-control-allow-origin" not in res.headers

        allowed = client.get("/api/health", headers={"Origin": "https://ai-researchops.vercel.app"})
        assert allowed.status_code == 200
        assert allowed.headers.get("access-control-allow-origin") == "https://ai-researchops.vercel.app"
        assert allowed.headers.get("access-control-allow-credentials") is None


def test_oversized_payload_rejected_413() -> None:
    with TestClient(app) as client:
        huge = "A" * (300 * 1024)
        res = client.post(
            "/api/rag/query",
            content=f'{{"query":"{huge}"}}',
            headers={"Content-Type": "application/json"},
        )
        assert res.status_code == 413


def test_ast_guard_blocks_recursive_cte_cross_join_and_dos_functions() -> None:
    recursive_sql = "WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM cnt) SELECT x FROM cnt"
    assert validate_and_rewrite_sql(recursive_sql)["allowed"] is False

    cross_sql = "SELECT i.ticker FROM issuers i CROSS JOIN financial_statements f"
    assert validate_and_rewrite_sql(cross_sql)["allowed"] is False

    dos_fn = "SELECT zeroblob(100000000) FROM issuers"
    assert validate_and_rewrite_sql(dos_fn)["allowed"] is False

    info_fn = "SELECT sqlite_source_id() FROM issuers"
    assert validate_and_rewrite_sql(info_fn)["allowed"] is False


def test_embedder_never_deserializes_pickle(tmp_path: Path) -> None:
    fake_pkl = tmp_path / "malicious.pkl"
    fake_pkl.write_bytes(b"cos\nsystem\n(S'echo pwn'\ntR.")
    assert LocalDenseEmbedder.load(fake_pkl) is None


def test_csv_formula_neutralization() -> None:
    assert csv_safe_cell("=HYPERLINK(\"http://evil\")") == "'=HYPERLINK(\"http://evil\")"
    assert csv_safe_cell("@SUM(A1:A2)") == "'@SUM(A1:A2)"
    assert csv_safe_cell("-0.125") == "-0.125"
    assert csv_safe_cell("+1+2") == "'+1+2"
