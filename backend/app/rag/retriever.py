from __future__ import annotations

import math
import re
import threading
from collections import Counter, defaultdict
from typing import Any

import numpy as np
from sqlalchemy import func, text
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

_CACHE_LOCK = threading.Lock()
_CACHED_KEY: tuple[str, int, str] | None = None
_CACHED_RETRIEVER: "HybridRetriever | None" = None
_CORPUS_VERSION: int = 0


def tokenize(text_val: str) -> list[str]:
    return [t for t in FIN_TOKEN_RE.findall(text_val.lower()) if t not in STOPWORDS and len(t) > 1]


def get_corpus_version() -> int:
    return _CORPUS_VERSION


def _corpus_fingerprint(db: Session) -> tuple[str, int, str]:
    bind_url = str(db.bind.url) if db.bind is not None else "unknown"
    count, max_id = db.query(func.count(FilingChunk.chunk_id), func.max(FilingChunk.chunk_id)).one()
    return (bind_url, int(count or 0), str(max_id or ""))


def invalidate_retriever_cache() -> None:
    global _CACHED_KEY, _CACHED_RETRIEVER, _CORPUS_VERSION
    with _CACHE_LOCK:
        _CACHED_KEY = None
        _CACHED_RETRIEVER = None
        _CORPUS_VERSION += 1


def get_retriever(db: Session) -> "HybridRetriever":
    """Return a cached HybridRetriever singleton, auto-rebuilding only if corpus mutates."""
    global _CACHED_KEY, _CACHED_RETRIEVER
    fp = _corpus_fingerprint(db)
    with _CACHE_LOCK:
        if _CACHED_RETRIEVER is not None and _CACHED_KEY == fp:
            return _CACHED_RETRIEVER
    built = HybridRetriever(db)
    with _CACHE_LOCK:
        _CACHED_KEY = fp
        _CACHED_RETRIEVER = built
    return built


class HybridRetriever:
    """Cached BM25 (inverted posting index) + Dense Cosine (NumPy / PostgreSQL pgvector ANN) + RRF."""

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
        self.chunk_idx_by_id: dict[str, int] = {}
        self.doc_tokens: list[list[str]] = []
        self.doc_tfs: list[Counter[str]] = []

        for idx, (chunk, filing, issuer) in enumerate(rows):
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
                "source": getattr(filing, "source", "seed"),
                "citation_tag": f"[{chunk.ticker} {chunk.fiscal_period} §{chunk.section} p.{chunk.page_number}]",
            }
            self.chunks.append(meta)
            self.chunk_idx_by_id[chunk.chunk_id] = idx
            full_text = f"{chunk.ticker} {issuer.company_name} {chunk.fiscal_period} {chunk.section} {chunk.content}"
            toks = tokenize(full_text)
            self.doc_tokens.append(toks)
            self.doc_tfs.append(Counter(toks))

        self.n_docs = len(self.chunks)
        self.avgdl = sum(len(t) for t in self.doc_tokens) / max(self.n_docs, 1)

        df_counter: Counter[str] = Counter()
        for tf in self.doc_tfs:
            for term in tf:
                df_counter[term] += 1
        self.idf: dict[str, float] = {
            term: math.log((self.n_docs - df + 0.5) / (df + 0.5) + 1.0)
            for term, df in df_counter.items()
        }

        # Precompute BM25 inverted posting index (k1=1.5, b=0.75) -> O(postings) query scoring!
        k1 = 1.5
        b = 0.75
        avgdl = max(self.avgdl, 1.0)
        postings: dict[str, list[tuple[int, float]]] = defaultdict(list)
        for i, tf in enumerate(self.doc_tfs):
            dl = len(self.doc_tokens[i])
            denom_norm = k1 * (1.0 - b + b * dl / avgdl)
            for term, freq in tf.items():
                w = self.idf[term] * (freq * (k1 + 1.0)) / (freq + denom_norm)
                postings[term].append((i, w))
        self.bm25_postings: dict[str, list[tuple[int, float]]] = dict(postings)

        # Precompile ticker boundary patterns once
        distinct_tickers = sorted({c["ticker"] for c in self.chunks})
        self.ticker_patterns: list[tuple[str, re.Pattern[str]]] = []
        for tk in distinct_tickers:
            tk_low = tk.lower()
            base_low = tk_low.replace(".jk", "")
            pat = re.compile(rf"\b(?:{re.escape(tk_low)}|{re.escape(base_low)})\b")
            self.ticker_patterns.append((tk, pat))

        self.embedder: LocalDenseEmbedder | None = None
        self.vectors = np.zeros((0, 128), dtype=np.float32)
        if self.n_docs > 0:
            embed_texts = [
                f"{c['ticker']} {c['fiscal_period']} {c['section']} {c['content']}"
                for c in self.chunks
            ]
            self.embedder = LocalDenseEmbedder()
            self.vectors = self.embedder.fit_transform(embed_texts)

    def _bm25_scores(self, query: str) -> np.ndarray:
        q_toks = tokenize(query)
        scores = np.zeros(self.n_docs, dtype=np.float64)
        if not q_toks:
            return scores
        postings = self.bm25_postings
        for term in q_toks:
            plist = postings.get(term)
            if plist:
                for doc_idx, weight in plist:
                    scores[doc_idx] += weight
        return scores

    def _dense_scores_pgvector(
        self,
        db: Session,
        q_vec: np.ndarray,
        ticker: str | None = None,
        market: str | None = None,
    ) -> tuple[np.ndarray, bool]:
        """Execute native PostgreSQL pgvector cosine distance (<=>) when running on Postgres."""
        if db.bind is None or db.bind.dialect.name != "postgresql":
            return np.zeros(self.n_docs, dtype=np.float64), False
        try:
            vec_literal = "[" + ",".join(f"{float(x):.6f}" for x in q_vec.tolist()) + "]"
            clauses = ["fc.embedding_vec IS NOT NULL"]
            params: dict[str, Any] = {"qvec": vec_literal, "lim": max(self.n_docs, 100)}
            if ticker:
                clauses.append("UPPER(fc.ticker) = :tk")
                params["tk"] = ticker.upper()
            if market and market.upper() in {"US", "IDX"}:
                clauses.append("UPPER(iss.market) = :mkt")
                params["mkt"] = market.upper()
            where_sql = " AND ".join(clauses)
            sql = text(
                f"SELECT fc.chunk_id, 1.0 - (fc.embedding_vec <=> CAST(:qvec AS vector)) AS cos_sim "
                f"FROM filing_chunks fc "
                f"JOIN filings f ON fc.filing_id = f.filing_id "
                f"JOIN issuers iss ON f.ticker = iss.ticker "
                f"WHERE {where_sql} "
                f"ORDER BY fc.embedding_vec <=> CAST(:qvec AS vector) ASC "
                f"LIMIT :lim"
            )
            rows = db.execute(sql, params).fetchall()
            if not rows:
                return np.zeros(self.n_docs, dtype=np.float64), False
            scores = np.zeros(self.n_docs, dtype=np.float64)
            for cid, sim in rows:
                idx = self.chunk_idx_by_id.get(str(cid))
                if idx is not None:
                    scores[idx] = float(sim or 0.0)
            return scores, True
        except Exception:
            return np.zeros(self.n_docs, dtype=np.float64), False

    def _dense_scores(
        self,
        query: str,
        db: Session | None = None,
        ticker: str | None = None,
        market: str | None = None,
    ) -> tuple[np.ndarray, str]:
        if self.n_docs == 0 or self.embedder is None:
            return np.zeros(self.n_docs, dtype=np.float64), "empty"
        q_vec = self.embedder.transform_one(query)
        if db is not None:
            pg_scores, used_pg = self._dense_scores_pgvector(db, q_vec, ticker=ticker, market=market)
            if used_pg:
                return pg_scores, "pgvector_cosine_ann"
        return (self.vectors @ q_vec).astype(np.float64), "numpy_cosine"

    def _rank_candidates(
        self,
        query: str,
        bm25: np.ndarray,
        dense: np.ndarray,
        top_k: int,
        ticker: str | None,
        market: str | None,
        rrf_k: int,
    ) -> tuple[list[int], list[int], list[int], dict[int, int], dict[int, int], dict[int, float]]:
        tk_u = ticker.upper() if ticker else None
        mk_u = market.upper() if market and market.upper() in {"US", "IDX"} else None
        if not tk_u and not mk_u:
            allowed = list(range(self.n_docs))
        else:
            allowed = [
                idx
                for idx, c in enumerate(self.chunks)
                if (not tk_u or c["ticker"].upper() == tk_u)
                and (not mk_u or c["market"].upper() == mk_u)
            ]
        if not allowed:
            return [], [], [], {}, {}, {}

        bm25_order = sorted(allowed, key=lambda i: (-bm25[i], i))
        dense_order = sorted(allowed, key=lambda i: (-dense[i], i))
        bm25_rank = {idx: r + 1 for r, idx in enumerate(bm25_order)}
        dense_rank = {idx: r + 1 for r, idx in enumerate(dense_order)}

        rrf_scores: dict[int, float] = {
            idx: (1.0 / (rrf_k + bm25_rank[idx])) + (1.0 / (rrf_k + dense_rank[idx]))
            for idx in allowed
        }

        q_lower = query.lower()
        allowed_tickers = {self.chunks[idx]["ticker"] for idx in allowed}
        mentioned_tickers = [
            tk for tk, pat in self.ticker_patterns if tk in allowed_tickers and pat.search(q_lower)
        ]

        for idx in allowed:
            c = self.chunks[idx]
            if c["ticker"] in mentioned_tickers:
                rrf_scores[idx] += 0.004
            if c["fiscal_period"].lower() in q_lower:
                rrf_scores[idx] += 0.002

        hybrid_order = sorted(allowed, key=lambda i: (-rrf_scores[i], -bm25[i], i))

        if ticker is None and top_k >= 2 and len(mentioned_tickers) >= 2:
            picked: list[int] = []
            for tk in mentioned_tickers:
                best_for_tk = next((i for i in hybrid_order if self.chunks[i]["ticker"] == tk), None)
                if best_for_tk is not None and best_for_tk not in picked:
                    picked.append(best_for_tk)
            picked = sorted(picked, key=lambda i: (-rrf_scores[i], -bm25[i], i))[:top_k]
            remaining = [i for i in hybrid_order if i not in picked]
            memo_cap = min(4, top_k)
            combined = (picked + remaining)[:top_k]
            top_slice = sorted(combined[:memo_cap], key=lambda i: (-rrf_scores[i], -bm25[i], i))
            rest_slice = sorted(combined[memo_cap:], key=lambda i: (-rrf_scores[i], -bm25[i], i))
            hybrid_final = top_slice + rest_slice
        else:
            hybrid_final = hybrid_order[:top_k]

        return bm25_order, dense_order, hybrid_final, bm25_rank, dense_rank, rrf_scores

    def _materialize_hits(
        self,
        order: list[int],
        bm25: np.ndarray,
        dense: np.ndarray,
        bm25_rank: dict[int, int],
        dense_rank: dict[int, int],
        rrf_scores: dict[int, float],
    ) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for rank_idx, idx in enumerate(order, start=1):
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

    def retrieve_all_modes(
        self,
        query: str,
        top_k: int = 5,
        rrf_k: int = 60,
    ) -> tuple[dict[str, list[dict[str, Any]]], dict[str, float]]:
        """Single-pass BM25 + Dense + Hybrid retrieval for fast evaluation ablations (3x speedup)."""
        import time

        if self.n_docs == 0:
            return {"bm25": [], "dense": [], "hybrid": []}, {"bm25": 0.0, "dense": 0.0, "hybrid": 0.0}

        t0 = time.perf_counter()
        bm25 = self._bm25_scores(query)
        t_bm25 = (time.perf_counter() - t0) * 1000.0

        t1 = time.perf_counter()
        dense, _ = self._dense_scores(query)
        t_dense = (time.perf_counter() - t1) * 1000.0

        t2 = time.perf_counter()
        bm25_order, dense_order, hybrid_final, bm25_rank, dense_rank, rrf_scores = self._rank_candidates(
            query, bm25, dense, top_k, None, None, rrf_k
        )
        t_fuse = (time.perf_counter() - t2) * 1000.0

        hits_by_mode = {
            "bm25": self._materialize_hits(bm25_order[:top_k], bm25, dense, bm25_rank, dense_rank, rrf_scores),
            "dense": self._materialize_hits(dense_order[:top_k], bm25, dense, bm25_rank, dense_rank, rrf_scores),
            "hybrid": self._materialize_hits(hybrid_final, bm25, dense, bm25_rank, dense_rank, rrf_scores),
        }
        lats = {"bm25": t_bm25, "dense": t_dense, "hybrid": t_bm25 + t_dense + t_fuse}
        return hits_by_mode, lats

    def retrieve_with_compare(
        self,
        query: str,
        mode: str = "hybrid",
        top_k: int = 5,
        ticker: str | None = None,
        market: str | None = None,
        rrf_k: int = 60,
        db: Session | None = None,
    ) -> tuple[list[dict[str, Any]], dict[str, str | None], str]:
        """Single-pass retrieval returning (hits, mode_top1_compare, vector_backend)."""
        if self.n_docs == 0:
            return [], {"bm25": None, "dense": None, "hybrid": None}, "empty"

        bm25 = self._bm25_scores(query)
        dense, vec_backend = self._dense_scores(query, db=db, ticker=ticker, market=market)
        bm25_order, dense_order, hybrid_final, bm25_rank, dense_rank, rrf_scores = self._rank_candidates(
            query, bm25, dense, top_k, ticker, market, rrf_k
        )
        if not bm25_order:
            return [], {"bm25": None, "dense": None, "hybrid": None}, vec_backend

        mode_top1_compare = {
            "bm25": self.chunks[bm25_order[0]]["chunk_id"],
            "dense": self.chunks[dense_order[0]]["chunk_id"],
            "hybrid": self.chunks[hybrid_final[0]]["chunk_id"] if hybrid_final else None,
        }

        if mode == "bm25":
            final_order = bm25_order[:top_k]
        elif mode == "dense":
            final_order = dense_order[:top_k]
        else:
            final_order = hybrid_final

        return (
            self._materialize_hits(final_order, bm25, dense, bm25_rank, dense_rank, rrf_scores),
            mode_top1_compare,
            vec_backend,
        )

    def retrieve(
        self,
        query: str,
        mode: str = "hybrid",
        top_k: int = 5,
        ticker: str | None = None,
        market: str | None = None,
        rrf_k: int = 60,
        db: Session | None = None,
    ) -> list[dict[str, Any]]:
        hits, _cmp, _backend = self.retrieve_with_compare(
            query=query, mode=mode, top_k=top_k, ticker=ticker, market=market, rrf_k=rrf_k, db=db
        )
        return hits
