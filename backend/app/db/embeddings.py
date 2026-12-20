from __future__ import annotations

import pickle
from pathlib import Path
from typing import Sequence

import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

from app.config import DATA_DIR

EMBED_DIM = 128
INDEX_PATH: Path = DATA_DIR / "local_embed_index.pkl"


class LocalDenseEmbedder:
    """Deterministic local 128-dim dense embedder (TF-IDF n-gram + TruncatedSVD + L2)."""

    def __init__(self, dim: int = EMBED_DIM) -> None:
        self.dim = dim
        self.vectorizer = TfidfVectorizer(
            ngram_range=(1, 2),
            sublinear_tf=True,
            min_df=1,
            max_features=4096,
            token_pattern=r"(?u)\b[A-Za-z][A-Za-z0-9._&%-]+\b",
            stop_words="english",
        )
        self.svd: TruncatedSVD | None = None
        self.actual_dim: int = dim

    def fit_transform(self, texts: Sequence[str]) -> np.ndarray:
        tfidf = self.vectorizer.fit_transform(texts)
        n_features = tfidf.shape[1]
        n_docs = tfidf.shape[0]
        target = max(2, min(self.dim, n_features - 1, n_docs - 1))
        self.svd = TruncatedSVD(n_components=target, random_state=42)
        reduced = self.svd.fit_transform(tfidf).astype(np.float32)
        # Pad with zeros if corpus/vocab is smaller than target EMBED_DIM so pgvector(128) always matches.
        if reduced.shape[1] < self.dim:
            pad = np.zeros((reduced.shape[0], self.dim - reduced.shape[1]), dtype=np.float32)
            reduced = np.hstack([reduced, pad])
        self.actual_dim = self.dim
        return normalize(reduced, norm="l2").astype(np.float32)

    def transform_one(self, text: str) -> np.ndarray:
        if self.svd is None:
            raise RuntimeError("LocalDenseEmbedder has not been fitted.")
        tfidf = self.vectorizer.transform([text])
        reduced = self.svd.transform(tfidf).astype(np.float32)
        if reduced.shape[1] < self.dim:
            pad = np.zeros((1, self.dim - reduced.shape[1]), dtype=np.float32)
            reduced = np.hstack([reduced, pad])
        return normalize(reduced, norm="l2").astype(np.float32)[0]

    def save(self, path: Path = INDEX_PATH) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("wb") as fh:
            pickle.dump({"vectorizer": self.vectorizer, "svd": self.svd, "dim": self.dim}, fh)

    @classmethod
    def load(cls, path: Path = INDEX_PATH) -> "LocalDenseEmbedder | None":
        if not path.exists():
            return None
        with path.open("rb") as fh:
            payload = pickle.load(fh)
        inst = cls(dim=payload["dim"])
        inst.vectorizer = payload["vectorizer"]
        inst.svd = payload["svd"]
        inst.actual_dim = payload["dim"]
        return inst
