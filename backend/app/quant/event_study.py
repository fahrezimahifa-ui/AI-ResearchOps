from __future__ import annotations

import json
from typing import Any

import numpy as np
from scipy import stats
from sqlalchemy.orm import Session

from app.db.models import Filing, Issuer


def compute_event_study(db: Session, market: str = "ALL", window: str = "5d") -> dict[str, Any]:
    """Run statistical OLS, Pearson, Spearman & Long-Short tercile event study on filing tone vs CAR."""
    col_map = {"5d": "car_5d_pct", "10d": "car_10d_pct", "20d": "car_20d_pct"}
    car_key = col_map.get(window, "car_5d_pct")
    active_window = window if window in col_map else "5d"

    query = db.query(Filing, Issuer).join(Issuer, Filing.ticker == Issuer.ticker).filter(Filing.is_synthetic_car == 1)
    if market.upper() in {"US", "IDX"}:
        query = query.filter(Issuer.market == market.upper())
    rows = query.order_by(Filing.filing_date.desc()).all()

    records: list[dict[str, Any]] = []
    for filing, issuer in rows:
        car_val = float(getattr(filing, car_key))
        records.append(
            {
                "filing_id": filing.filing_id,
                "ticker": filing.ticker,
                "company_name": issuer.company_name,
                "market": issuer.market,
                "sector": issuer.sector,
                "fiscal_period": filing.fiscal_period,
                "filing_type": filing.filing_type,
                "filing_date": filing.filing_date,
                "title": filing.title,
                "benchmark_ticker": filing.benchmark_ticker,
                "sentiment_polarity": filing.sentiment_polarity,
                "uncertainty_index": filing.uncertainty_index,
                "pos_word_count": filing.pos_word_count,
                "neg_word_count": filing.neg_word_count,
                "unc_word_count": filing.unc_word_count,
                "car_5d_pct": filing.car_5d_pct,
                "car_10d_pct": filing.car_10d_pct,
                "car_20d_pct": filing.car_20d_pct,
                "active_car_pct": car_val,
                "car_path": json.loads(filing.car_path_json),
            }
        )

    n = len(records)
    if n < 3:
        return {
            "market": market.upper(),
            "window": active_window,
            "n_filings": n,
            "stats": {},
            "ols_line": [],
            "trajectory": [],
            "filings": records,
        }

    x = np.array([r["sentiment_polarity"] for r in records], dtype=np.float64)
    y = np.array([r["active_car_pct"] for r in records], dtype=np.float64)

    lin = stats.linregress(x, y)
    pearson_r, pearson_p = stats.pearsonr(x, y)
    spearman_rho, spearman_p = stats.spearmanr(x, y)

    # Calculate OLS t-statistic for slope
    se = lin.stderr if lin.stderr and lin.stderr > 0 else 1e-9
    t_stat = float(lin.slope / se)

    # Long-Short Sentiment Tercile portfolio spread
    sorted_recs = sorted(records, key=lambda r: r["sentiment_polarity"], reverse=True)
    tercile_size = max(2, n // 3)
    top_group = sorted_recs[:tercile_size]
    bottom_group = sorted_recs[-tercile_size:]
    top_cars = np.array([r["active_car_pct"] for r in top_group], dtype=np.float64)
    bottom_cars = np.array([r["active_car_pct"] for r in bottom_group], dtype=np.float64)
    welch_t, welch_p = stats.ttest_ind(top_cars, bottom_cars, equal_var=False)

    top_ids = {r["filing_id"] for r in top_group}
    bot_ids = {r["filing_id"] for r in bottom_group}
    for r in records:
        if r["filing_id"] in top_ids:
            r["tercile"] = "Top Tone"
        elif r["filing_id"] in bot_ids:
            r["tercile"] = "Bottom Tone"
        else:
            r["tercile"] = "Mid Tone"

    # Build average daily CAR trajectory from t-1 to t+20
    days = list(range(-1, 21))
    trajectory: list[dict[str, float | int]] = []
    for idx, d in enumerate(days):
        all_v = float(np.mean([r["car_path"][idx]["car_pct"] for r in records]))
        top_v = float(np.mean([r["car_path"][idx]["car_pct"] for r in top_group]))
        bot_v = float(np.mean([r["car_path"][idx]["car_pct"] for r in bottom_group]))
        trajectory.append(
            {
                "day": d,
                "label": f"t{d:+d}" if d != 0 else "t=0",
                "top_tone_car_pct": round(top_v, 3),
                "bottom_tone_car_pct": round(bot_v, 3),
                "all_filings_car_pct": round(all_v, 3),
                "spread_pct": round(top_v - bot_v, 3),
            }
        )

    x_min, x_max = float(np.min(x)), float(np.max(x))
    ols_line = [
        {"x": round(x_min, 4), "y": round(float(lin.intercept + lin.slope * x_min), 3)},
        {"x": round(x_max, 4), "y": round(float(lin.intercept + lin.slope * x_max), 3)},
    ]

    return {
        "market": market.upper(),
        "window": active_window,
        "n_filings": n,
        "tercile_size": tercile_size,
        "stats": {
            "pearson_r": round(float(pearson_r), 4),
            "pearson_p": round(float(pearson_p), 6),
            "spearman_rho": round(float(spearman_rho), 4),
            "spearman_p": round(float(spearman_p), 6),
            "ols_alpha": round(float(lin.intercept), 4),
            "ols_beta": round(float(lin.slope), 4),
            "r_squared": round(float(lin.rvalue ** 2), 4),
            "ols_t_stat": round(t_stat, 3),
            "ols_p_value": round(float(lin.pvalue), 6),
            "top_tercile_mean_car_pct": round(float(np.mean(top_cars)), 3),
            "bottom_tercile_mean_car_pct": round(float(np.mean(bottom_cars)), 3),
            "long_short_spread_pct": round(float(np.mean(top_cars) - np.mean(bottom_cars)), 3),
            "welch_t_stat": round(float(welch_t), 3),
            "welch_p_value": round(float(welch_p), 6),
            "statistically_significant_5pct": bool(float(lin.pvalue) < 0.05),
        },
        "ols_line": ols_line,
        "trajectory": trajectory,
        "filings": [
            {k: v for k, v in r.items() if k != "car_path"}
            for r in records
        ],
    }
