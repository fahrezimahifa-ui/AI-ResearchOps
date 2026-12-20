from __future__ import annotations

import hashlib
import json
import math
from typing import Any

import numpy as np
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.corpus_data import FILINGS_DATA, FINANCIAL_STATEMENTS, ISSUERS
from app.db.embeddings import INDEX_PATH, LocalDenseEmbedder
from app.db.models import Filing, FilingChunk, FinancialStatement, Issuer
from app.quant.lexicon import score_financial_tone


def _build_car_path(filing_id: str, car_5d: float, car_10d: float, car_20d: float) -> list[dict[str, float | int]]:
    """Construct a deterministic 22-point daily CAR curve (t-1..t+20) hitting exact 5d/10d/20d marks."""
    seed = int(hashlib.md5(filing_id.encode("utf-8")).hexdigest()[:8], 16)
    rng = np.random.default_rng(seed)
    anchors = {
        -1: 0.0,
        0: round(car_5d * 0.42, 3),
        5: car_5d,
        10: car_10d,
        20: car_20d,
    }
    days = list(range(-1, 21))
    anchor_x = sorted(anchors.keys())
    anchor_y = [anchors[x] for x in anchor_x]
    base_curve = np.interp(days, anchor_x, anchor_y)
    path: list[dict[str, float | int]] = []
    for d, val in zip(days, base_curve):
        if d in anchors:
            final_val = anchors[d]
        else:
            jitter = float(rng.normal(0.0, 0.16)) * math.sin(d * 0.7)
            final_val = round(float(val) + jitter, 3)
        path.append({"day": d, "car_pct": final_val})
    return path


def seed_database(db: Session, force_reembed: bool = False) -> dict[str, int]:
    """Idempotently seed 12 issuers, 36 financial statements, 24 filings, and 120 embedded chunks."""
    existing_issuers = db.query(Issuer).count()
    existing_chunks = db.query(FilingChunk).count()
    if (
        existing_issuers == len(ISSUERS)
        and existing_chunks == 120
        and INDEX_PATH.exists()
        and not force_reembed
    ):
        return {
            "issuers": existing_issuers,
            "financial_statements": db.query(FinancialStatement).count(),
            "filings": db.query(Filing).count(),
            "filing_chunks": existing_chunks,
        }

    # Seed issuers
    for row in ISSUERS:
        if not db.get(Issuer, row["ticker"]):
            db.add(Issuer(**row))
    db.flush()

    # Seed financial statements
    if db.query(FinancialStatement).count() == 0:
        for stmt in FINANCIAL_STATEMENTS:
            db.add(FinancialStatement(**stmt))
    db.flush()

    # Collect all chunk texts to fit deterministic 128-dim SVD dense embedder
    chunk_records: list[dict[str, Any]] = []
    filing_records: list[dict[str, Any]] = []

    for f in FILINGS_DATA:
        full_text = " ".join(content for _sec, _pg, content in f["sections"])
        tone = score_financial_tone(full_text)
        car_path = _build_car_path(f["filing_id"], f["car_5d_pct"], f["car_10d_pct"], f["car_20d_pct"])
        filing_records.append(
            {
                "filing_id": f["filing_id"],
                "ticker": f["ticker"],
                "fiscal_period": f["fiscal_period"],
                "filing_type": f["filing_type"],
                "filing_date": f["filing_date"],
                "title": f["title"],
                "benchmark_ticker": f["benchmark_ticker"],
                "benchmark_return_5d_pct": f["benchmark_return_5d_pct"],
                "car_5d_pct": f["car_5d_pct"],
                "car_10d_pct": f["car_10d_pct"],
                "car_20d_pct": f["car_20d_pct"],
                "sentiment_polarity": float(tone["sentiment_polarity"]),
                "uncertainty_index": float(tone["uncertainty_index"]),
                "pos_word_count": int(tone["pos_word_count"]),
                "neg_word_count": int(tone["neg_word_count"]),
                "unc_word_count": int(tone["unc_word_count"]),
                "car_path_json": json.dumps(car_path),
            }
        )
        for idx, (section, page_num, content) in enumerate(f["sections"], start=1):
            chunk_records.append(
                {
                    "chunk_id": f"{f['filing_id']}-C{idx}",
                    "filing_id": f["filing_id"],
                    "ticker": f["ticker"],
                    "fiscal_period": f["fiscal_period"],
                    "section": section,
                    "page_number": page_num,
                    "content": content,
                    "token_count": len(content.split()),
                }
            )

    # Enrich embedded string with issuer/period/section context for clean dense semantic clustering
    embed_texts = [
        f"{c['ticker']} {c['fiscal_period']} {c['section']} {c['content']}" for c in chunk_records
    ]
    embedder = LocalDenseEmbedder()
    vectors = embedder.fit_transform(embed_texts)
    embedder.save()

    for f_rec in filing_records:
        existing = db.get(Filing, f_rec["filing_id"])
        if existing:
            for k, v in f_rec.items():
                setattr(existing, k, v)
        else:
            db.add(Filing(**f_rec))
    db.flush()

    for c_rec, vec in zip(chunk_records, vectors):
        vec_list = [round(float(x), 6) for x in vec.tolist()]
        payload = {**c_rec, "embedding_json": json.dumps(vec_list)}
        existing_c = db.get(FilingChunk, c_rec["chunk_id"])
        if existing_c:
            for k, v in payload.items():
                setattr(existing_c, k, v)
        else:
            db.add(FilingChunk(**payload))
    db.commit()

    # Populate native pgvector column when running against PostgreSQL
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        for c_rec, vec in zip(chunk_records, vectors):
            vec_str = "[" + ",".join(f"{float(x):.6f}" for x in vec.tolist()) + "]"
            db.execute(
                text(
                    "UPDATE filing_chunks SET embedding_vec = CAST(:vec AS vector) "
                    "WHERE chunk_id = :cid"
                ),
                {"vec": vec_str, "cid": c_rec["chunk_id"]},
            )
        db.commit()

    return {
        "issuers": db.query(Issuer).count(),
        "financial_statements": db.query(FinancialStatement).count(),
        "filings": db.query(Filing).count(),
        "filing_chunks": db.query(FilingChunk).count(),
    }
