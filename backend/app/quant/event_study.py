from __future__ import annotations

import json
import math
import threading
from typing import Any

from sqlalchemy.orm import Session

from app.db.models import Filing, Issuer
from app.rag.retriever import get_corpus_version

_ES_LOCK = threading.Lock()
_ES_CACHE: dict[tuple[str, int, str, str], dict[str, Any]] = {}


def _betacf(a: float, b: float, x: float) -> float:
    """Lentz's continued fraction for regularized incomplete beta I_x(a, b)."""
    max_iter = 200
    eps = 3.0e-12
    fpmin = 1.0e-300
    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < fpmin:
        d = fpmin
    d = 1.0 / d
    h = d
    for m in range(1, max_iter + 1):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < eps:
            break
    return h


def _betainc(a: float, b: float, x: float) -> float:
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    bt = math.exp(
        math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1.0 - x)
    )
    if x < (a + 1.0) / (a + b + 2.0):
        return bt * _betacf(a, b, x) / a
    return 1.0 - bt * _betacf(b, a, 1.0 - x) / b


def _student_t_two_tailed_p(t_abs: float, df: float) -> float:
    """Exact two-tailed Student-t p-value matching scipy.stats.t.sf(|t|, df) * 2."""
    if df <= 0.0 or not math.isfinite(t_abs):
        return 1.0
    if t_abs <= 0.0:
        return 1.0
    x = df / (df + t_abs * t_abs)
    return max(0.0, min(1.0, _betainc(0.5 * df, 0.5, x)))


def _linregress(xs: list[float], ys: list[float]) -> tuple[float, float, float, float, float]:
    """Return (slope, intercept, r_value, p_value, std_err) matching scipy.stats.linregress."""
    n = len(xs)
    mx = sum(xs) / n
    my = sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    syy = sum((y - my) ** 2 for y in ys)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    if sxx <= 1e-18 or syy <= 1e-18:
        return 0.0, my, 0.0, 1.0, 1e-9
    slope = sxy / sxx
    intercept = my - slope * mx
    r = max(-1.0, min(1.0, sxy / math.sqrt(sxx * syy)))
    df = n - 2
    if df <= 0:
        return slope, intercept, r, 1.0, 1e-9
    sse = max(0.0, syy - slope * sxy)
    stderr = math.sqrt((sse / df) / sxx) if sxx > 0 else 1e-9
    if abs(r) >= 1.0 - 1e-15:
        pval = 0.0
    else:
        t_val = abs(r) * math.sqrt(df / max(1e-18, 1.0 - r * r))
        pval = _student_t_two_tailed_p(t_val, float(df))
    return slope, intercept, r, pval, stderr


def _average_ranks(vals: list[float]) -> list[float]:
    n = len(vals)
    indexed = sorted(enumerate(vals), key=lambda p: p[1])
    ranks = [0.0] * n
    i = 0
    while i < n:
        j = i
        while j + 1 < n and indexed[j + 1][1] == indexed[i][1]:
            j += 1
        avg_rank = 0.5 * (i + j) + 1.0
        for k in range(i, j + 1):
            ranks[indexed[k][0]] = avg_rank
        i = j + 1
    return ranks


def _spearmanr(xs: list[float], ys: list[float]) -> tuple[float, float]:
    rx = _average_ranks(xs)
    ry = _average_ranks(ys)
    _slope, _intercept, rho, pval, _se = _linregress(rx, ry)
    return rho, pval


def _welch_ttest(a: list[float], b: list[float]) -> tuple[float, float]:
    na, nb = len(a), len(b)
    if na < 2 or nb < 2:
        return 0.0, 1.0
    ma = sum(a) / na
    mb = sum(b) / nb
    va = sum((v - ma) ** 2 for v in a) / (na - 1)
    vb = sum((v - mb) ** 2 for v in b) / (nb - 1)
    sa = va / na
    sb = vb / nb
    denom = math.sqrt(sa + sb)
    if denom <= 1e-18:
        return 0.0, 1.0
    t_stat = (ma - mb) / denom
    df_den = (sa * sa) / (na - 1) + (sb * sb) / (nb - 1)
    df = ((sa + sb) ** 2) / df_den if df_den > 1e-18 else float(na + nb - 2)
    return t_stat, _student_t_two_tailed_p(abs(t_stat), df)


def invalidate_event_study_cache() -> None:
    with _ES_LOCK:
        _ES_CACHE.clear()


def compute_event_study(db: Session, market: str = "ALL", window: str = "5d") -> dict[str, Any]:
    """Run statistical OLS, Pearson, Spearman & Long-Short tercile event study (zero SciPy)."""
    col_map = {"5d": "car_5d_pct", "10d": "car_10d_pct", "20d": "car_20d_pct"}
    car_key = col_map.get(window, "car_5d_pct")
    active_window = window if window in col_map else "5d"
    mkt_norm = market.upper() if market.upper() in {"US", "IDX"} else "ALL"
    bind_url = str(db.bind.url) if db.bind is not None else "unknown"
    cache_key = (bind_url, get_corpus_version(), mkt_norm, active_window)

    with _ES_LOCK:
        cached = _ES_CACHE.get(cache_key)
        if cached is not None:
            return cached

    query = db.query(Filing, Issuer).join(Issuer, Filing.ticker == Issuer.ticker).filter(Filing.is_synthetic_car == 1)
    if mkt_norm in {"US", "IDX"}:
        query = query.filter(Issuer.market == mkt_norm)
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
            "market": mkt_norm,
            "window": active_window,
            "n_filings": n,
            "stats": {},
            "ols_line": [],
            "trajectory": [],
            "filings": records,
        }

    x = [float(r["sentiment_polarity"]) for r in records]
    y = [float(r["active_car_pct"]) for r in records]

    slope, intercept, pearson_r, pearson_p, stderr = _linregress(x, y)
    spearman_rho, spearman_p = _spearmanr(x, y)
    se = stderr if stderr and stderr > 0 else 1e-9
    t_stat = float(slope / se)

    # Long-Short Sentiment Tercile portfolio spread
    sorted_recs = sorted(records, key=lambda r: r["sentiment_polarity"], reverse=True)
    tercile_size = max(2, n // 3)
    top_group = sorted_recs[:tercile_size]
    bottom_group = sorted_recs[-tercile_size:]
    top_cars = [float(r["active_car_pct"]) for r in top_group]
    bottom_cars = [float(r["active_car_pct"]) for r in bottom_group]
    welch_t, welch_p = _welch_ttest(top_cars, bottom_cars)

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
    trajectory: list[dict[str, float | int | str]] = []
    n_top = len(top_group)
    n_bot = len(bottom_group)
    for idx, d in enumerate(days):
        all_v = sum(r["car_path"][idx]["car_pct"] for r in records) / n
        top_v = sum(r["car_path"][idx]["car_pct"] for r in top_group) / n_top
        bot_v = sum(r["car_path"][idx]["car_pct"] for r in bottom_group) / n_bot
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

    x_min, x_max = min(x), max(x)
    ols_line = [
        {"x": round(x_min, 4), "y": round(intercept + slope * x_min, 3)},
        {"x": round(x_max, 4), "y": round(intercept + slope * x_max, 3)},
    ]

    top_mean = sum(top_cars) / n_top
    bot_mean = sum(bottom_cars) / n_bot
    result = {
        "market": mkt_norm,
        "window": active_window,
        "n_filings": n,
        "tercile_size": tercile_size,
        "stats": {
            "pearson_r": round(float(pearson_r), 4),
            "pearson_p": round(float(pearson_p), 6),
            "spearman_rho": round(float(spearman_rho), 4),
            "spearman_p": round(float(spearman_p), 6),
            "ols_alpha": round(float(intercept), 4),
            "ols_beta": round(float(slope), 4),
            "r_squared": round(float(pearson_r ** 2), 4),
            "ols_t_stat": round(t_stat, 3),
            "ols_p_value": round(float(pearson_p), 6),
            "top_tercile_mean_car_pct": round(top_mean, 3),
            "bottom_tercile_mean_car_pct": round(bot_mean, 3),
            "long_short_spread_pct": round(top_mean - bot_mean, 3),
            "welch_t_stat": round(float(welch_t), 3),
            "welch_p_value": round(float(welch_p), 6),
            "statistically_significant_5pct": bool(float(pearson_p) < 0.05),
        },
        "ols_line": ols_line,
        "trajectory": trajectory,
        "filings": [{k: v for k, v in r.items() if k != "car_path"} for r in records],
    }

    with _ES_LOCK:
        _ES_CACHE[cache_key] = result
    return result
