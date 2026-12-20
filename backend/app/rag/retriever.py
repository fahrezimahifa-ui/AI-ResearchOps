from __future__ import annotations

import json
import math
import re
from collections import Counter
from typing import Any

import numpy as np
from sqlalchemy.orm import Session

from app.db.embeddings import LocalDenseEmbedder
from app.db.models import Filing, FilingChunk, Issuer

FIN_TOKEN_RE = re.compile(r"[a-z0-9]+(?:\.[a-z0-9]+)?")
STOPWORDS: frozenset[str] = frozenset({
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "have", "has", "had", "into", "over", "about", "what", "which", "when", "where",
    "how", "did", "does", "their", "they", "them", "its", "also", "been", "being",
    "than", "then", "more", "most", "such", "some", "any", "all", "can", "will",
    "would", "could", "should", "may", "might", "each", "between", "across", "during",
})


def tokenize(text: str) -> list[str]:
    return [t for t in FIN_TOKEN_RE.findall(text.lower()) if t not in STOPWORDS and len(t) > 1]


class HybridRetriever:
    """In-memory accelerated BM25 + Dense Cosine (or pgvector) + Reciprocal Rank Fusion retriever."""

    def __init__(self, db: Session) -> None:
        self._load_index(db)

    def _load_index(self, db: Session) -> None:
        rows = (
            db.query(FilingChunk, Filing, Issuer)
            .join(Filing, FilingChunk.filing_id == Filing.filing_id)
            .join(Issuer, Filing.ticker == Issuer.ticker)
            .order_by(FilingChunk.chunk_id)
            .all()
        )
        self.chunks: list[dict[str, Any]] = []
        self.doc_tokens: list[list[str]] = []
        self.doc_tfs: list[Counter[str]] = []
        vectors: list[list[float]] = []

        for chunk, filing, issuer in rows:
            meta = {
                "chunk_id": chunk.chunk_id,
                "filing_id": chunk.filing_id,
                "ticker": chunk.ticker,
                "company_name": issuer.company_name,
                "market": issuer.market,
                "sector": issuer.sector,
                "fiscal_period": chunk.fiscal_period,
                "filing_type": filing.filing_type,
                "filing_date": filing.filing_date,
                "section": chunk.section,
                "page_number": chunk.page_number,
                "content": chunk.content,
                "token_count": chunk.token_count,
                "sentiment_polarity": filing.sentiment_polarity,
                "car_5d_pct": filing.car_5d_pct,
                "citation_tag": f"[{chunk.ticker} {chunk.fiscal_period} §{chunk.section} p.{chunk.page_number}]",
            }
            self.chunks.append(meta)
            # Tokenize with issuer context so exact ticker, company name, section, and year match strongly
            full_text = f"{chunk.ticker} {issuer.company_name} {chunk.fiscal_period} {chunk.section} {chunk.content}"
            toks = tokenize(full_text)
            self.doc_tokens.append(toks)
            self.doc_tfs.append(Counter(toks))
            vectors.append(json.loads(chunk.embedding_json))

        self.vectors = np.array(vectors, dtype=np.float32) if vectors else np.zeros((0, 128), dtype=np.float32)
        self.n_docs = len(self.chunks)
        self.avgdl = sum(len(t) for t in self.doc_tokens) / max(self.n_docs, 1)

        df_counter: Counter[str] = Counter()
        for toks in self.doc_tokens:
            for term in set(toks):
                df_counter[term] += 1
        self.idf: dict[str, float] = {
            term: math.log((self.n_docs - df + 0.5) / (df + 0.5) + 1.0)
            for term, df in df_counter.items()
        }
        self.embedder = LocalDenseEmbedder.load()
        if self.embedder is None and self.n_docs > 0:
            embed_texts = [
                f"{c['ticker']} {c['fiscal_period']} {c['section']} {c['content']}"
                for c in self.chunks
            ]
            # Fit in-memory fallback aligned with `self.chunks` order without overwriting
            # seed_corpus's persisted index file on disk.
            self.embedder = LocalDenseEmbedder()
            self.vectors = self.embedder.fit_transform(embed_texts)

    def _bm25_scores(self, query: str, k1: float = 1.5, b: float = 0.75) -> np.ndarray:
        q_toks = tokenize(query)
        scores = np.zeros(self.n_docs, dtype=np.float64)
        for i in range(self.n_docs):
            tf = self.doc_tfs[i]
            dl = len(self.doc_tokens[i])
            denom_norm = k1 * (1.0 - b + b * dl / max(self.avgdl, 1.0))
            s = 0.0
            for term in q_toks:
                if term in tf:
                    freq = tf[term]
                    idf = self.idf.get(term, 0.0)
                    s += idf * (freq * (k1 + 1.0)) / (freq + denom_norm)
            scores[i] = s
        return scores

    def _dense_scores(self, query: str) -> np.ndarray:
        if self.n_docs == 0 or self.embedder is None:
            return np.zeros(self.n_docs, dtype=np.float64)
        q_vec = self.embedder.transform_one(query)
        return (self.vectors @ q_vec).astype(np.float64)

    def retrieve(
        self,
        query: str,
        mode: str = "hybrid",
        top_k: int = 5,
        ticker: str | None = None,
        market: str | None = None,
        rrf_k: int = 60,
    ) -> list[dict[str, Any]]:
        if self.n_docs == 0:
            return []
        bm25 = self._bm25_scores(query)
        dense = self._dense_scores(query)

        # Apply optional issuer/market metadata filter before ranking
        allowed = []
        for idx, c in enumerate(self.chunks):
            if ticker and c["ticker"].upper() != ticker.upper():
                continue
            if market and market.upper() in {"US", "IDX"} and c["market"].upper() != market.upper():
                continue
            allowed.append(idx)
        if not allowed:
            return []

        bm25_order = sorted(allowed, key=lambda i: (-bm25[i], i))
        dense_order = sorted(allowed, key=lambda i: (-dense[i], i))
        bm25_rank = {idx: r + 1 for r, idx in enumerate(bm25_order)}
        dense_rank = {idx: r + 1 for r, idx in enumerate(dense_order)}

        # Reciprocal Rank Fusion combining sparse lexical + dense semantic signals
        rrf_scores: dict[int, float] = {}
        for idx in allowed:
            rrf_scores[idx] = (1.0 / (rrf_k + bm25_rank[idx])) + (1.0 / (rrf_k + dense_rank[idx]))

        # Slight precision boost when query explicitly names ticker/period present in chunk metadata
        q_lower = query.lower()
        distinct_tickers = sorted({self.chunks[idx]["ticker"] for idx in allowed})
        mentioned_tickers: list[str] = []
        for tk in distinct_tickers:
            tk_low = tk.lower()
            base_low = tk_low.replace(".jk", "")
            if re.search(rf"\b{re.escape(tk_low)}\b", q_lower) or re.search(rf"\b{re.escape(base_low)}\b", q_lower):
                mentioned_tickers.append(tk)

        for idx in allowed:
            c = self.chunks[idx]
            if c["ticker"] in mentioned_tickers:
                rrf_scores[idx] += 0.004
            if c["fiscal_period"].lower() in q_lower:
                rrf_scores[idx] += 0.002

        if mode == "bm25":
            final_order = bm25_order[:top_k]
        elif mode == "dense":
            final_order = dense_order[:top_k]
        else:
            ranked_all = sorted(allowed, key=lambda i: (-rrf_scores[i], -bm25[i], i))
            # Multi-issuer fairness: guarantee at least the best chunk per explicitly named issuer
            if ticker is None and top_k >= 2 and len(mentioned_tickers) >= 2:
                picked: list[int] = []
                for tk in mentioned_tickers:
                    best_for_tk = next((i for i in ranked_all if self.chunks[i]["ticker"] == tk), None)
                    if best_for_tk is not None and best_for_tk not in picked:
                        picked.append(best_for_tk)
                # Keep top-scoring guaranteed picks sorted by RRF, cap to top_k
                picked = sorted(picked, key=lambda i: (-rrf_scores[i], -bm25[i], i))[:top_k]
                # Guarantee promoted issuers sit inside top-4 so they appear in the synthesis memo
                remaining = [i for i in ranked_all if i not in picked]
                memo_cap = min(4, top_k)
                combined = (picked + remaining)[:top_k]
                # Keep overall ordering clean while keeping all promoted issuers within top memo_cap
                top_slice = sorted(combined[:memo_cap], key=lambda i: (-rrf_scores[i], -bm25[i], i))
                rest_slice = sorted(combined[memo_cap:], key=lambda i: (-rrf_scores[i], -bm25[i], i))
                final_order = top_slice + rest_slice
            else:
                final_order = ranked_all[:top_k]

        results: list[dict[str, Any]] = []
        for rank_idx, idx in enumerate(final_order, start=1):
            c = self.chunks[idx]
            results.append(
                {
                    **c,
                    "rank": rank_idx,
                    "bm25_rank": bm25_rank[idx],
                    "bm25_score": round(float(bm25[idx]), 4),
                    "dense_rank": dense_rank[idx],
                    "dense_score": round(float(dense[idx]), 4),
                    "rrf_score": round(float(rrf_scores[idx]), 5),
                    "rank_delta_vs_dense": dense_rank[idx] - rank_idx,
                    "rank_delta_vs_bm25": bm25_rank[idx] - rank_idx,
                }
            )
        return results
