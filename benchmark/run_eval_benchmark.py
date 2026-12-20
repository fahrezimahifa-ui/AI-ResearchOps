from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.db.database import SessionLocal, init_db
from app.db.seed_corpus import seed_database
from app.eval.runner import run_golden_evaluation
from app.quant.event_study import compute_event_study


def main() -> None:
    init_db()
    with SessionLocal() as db:
        counts = seed_database(db)
        eval_res = run_golden_evaluation(db, record_trace=True)
        ev_all_5d = compute_event_study(db, market="ALL", window="5d")
        ev_all_20d = compute_event_study(db, market="ALL", window="20d")

    s = eval_res["summary"]
    ab = s["retrieval_ablation"]
    print("=== AI-ResearchOps Reproducible Benchmark ===")
    print(f"Corpus: {counts}")
    print(f"Total Golden Cases: {s['total_cases']} | Passed: {s['total_passed']} ({s['pass_rate_pct']}%)")
    print(f"BM25-Only   -> Recall@5: {ab['bm25']['recall_at_5']:.4f} | MRR: {ab['bm25']['mrr']:.4f} | NDCG@5: {ab['bm25']['ndcg_at_5']:.4f} | p95: {ab['bm25']['p95_latency_ms']} ms")
    print(f"Dense-Only  -> Recall@5: {ab['dense']['recall_at_5']:.4f} | MRR: {ab['dense']['mrr']:.4f} | NDCG@5: {ab['dense']['ndcg_at_5']:.4f} | p95: {ab['dense']['p95_latency_ms']} ms")
    print(f"Hybrid RRF  -> Recall@5: {ab['hybrid']['recall_at_5']:.4f} | MRR: {ab['hybrid']['mrr']:.4f} | NDCG@5: {ab['hybrid']['ndcg_at_5']:.4f} | p95: {ab['hybrid']['p95_latency_ms']} ms")
    print(f"Hybrid Lift -> vs Dense: {s['hybrid_lift_vs_dense_pp']:+.2f} pp | vs BM25: {s['hybrid_lift_vs_bm25_pp']:+.2f} pp")
    print(f"Faithfulness: {s['mean_faithfulness']:.4f} | Unsupported Claim Rate: {s['unsupported_claim_rate_pct']}%")
    print(f"Text-to-SQL Exact Match: {s['sql_exact_match_count']}/12 ({s['sql_exact_match_pct']}%) | p95: {s['sql_p95_latency_ms']} ms")
    print(f"sqlglot Security Block Rate: {s['security_blocked_count']}/8 ({s['security_block_rate_pct']}%)")
    print(f"Event Study (ALL, 5D):  r={ev_all_5d['stats']['pearson_r']:.4f}, p={ev_all_5d['stats']['ols_p_value']:.6f}, R2={ev_all_5d['stats']['r_squared']:.4f}, L/S Spread={ev_all_5d['stats']['long_short_spread_pct']:+.3f}%")
    print(f"Event Study (ALL, 20D): r={ev_all_20d['stats']['pearson_r']:.4f}, p={ev_all_20d['stats']['ols_p_value']:.6f}, R2={ev_all_20d['stats']['r_squared']:.4f}, L/S Spread={ev_all_20d['stats']['long_short_spread_pct']:+.3f}%")


if __name__ == "__main__":
    main()
