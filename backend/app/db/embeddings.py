from __future__ import annotations

import math
import re
from collections import Counter
from pathlib import Path
from typing import Sequence

import numpy as np

from app.config import DATA_DIR

EMBED_DIM = 128
INDEX_PATH: Path = DATA_DIR / "local_embed_index.npz"

TOKEN_RE = re.compile(r"\b[A-Za-z][A-Za-z0-9._&%-]+\b")

# Compact English stopwords matching scikit-learn's core functional vocabulary
_STOP_WORDS: frozenset[str] = frozenset({
    "a", "about", "above", "across", "after", "afterwards", "again", "against", "all",
    "almost", "alone", "along", "already", "also", "although", "always", "am", "among",
    "amongst", "amoungst", "amount", "an", "and", "another", "any", "anyhow", "anyone",
    "anything", "anyway", "anywhere", "are", "around", "as", "at", "back", "be", "became",
    "because", "become", "becomes", "becoming", "been", "before", "beforehand", "behind",
    "being", "below", "beside", "besides", "between", "beyond", "both", "bottom", "but",
    "by", "call", "can", "cannot", "cant", "co", "con", "could", "couldnt", "de", "describe",
    "detail", "do", "done", "down", "due", "during", "each", "eg", "eight", "either",
    "eleven", "else", "elsewhere", "empty", "enough", "etc", "even", "ever", "every",
    "everyone", "everything", "everywhere", "except", "few", "fifteen", "fifty", "fill",
    "find", "fire", "first", "five", "for", "former", "formerly", "forty", "found", "four",
    "from", "front", "full", "further", "get", "give", "go", "had", "has", "hasnt", "have",
    "he", "hence", "her", "here", "hereafter", "hereby", "herein", "hereupon", "hers",
    "herself", "him", "himself", "his", "how", "however", "hundred", "i", "ie", "if", "in",
    "inc", "indeed", "interest", "into", "is", "it", "its", "itself", "keep", "last",
    "latter", "latterly", "least", "less", "ltd", "made", "many", "may", "me", "meanwhile",
    "might", "mill", "mine", "more", "moreover", "most", "mostly", "move", "much", "must",
    "my", "myself", "name", "namely", "neither", "never", "nevertheless", "next", "nine",
    "no", "nobody", "none", "noone", "nor", "not", "nothing", "now", "nowhere", "of", "off",
    "often", "on", "once", "one", "only", "onto", "or", "other", "others", "otherwise", "our",
    "ours", "ourselves", "out", "over", "own", "part", "per", "perhaps", "please", "put",
    "rather", "re", "same", "see", "seem", "seemed", "seeming", "seems", "serious", "several",
    "she", "should", "show", "side", "since", "sincere", "six", "sixty", "so", "some",
    "somehow", "someone", "something", "sometime", "sometimes", "somewhere", "still", "such",
    "system", "take", "ten", "than", "that", "the", "their", "them", "themselves", "then",
    "thence", "there", "thereafter", "thereby", "therefore", "therein", "thereupon", "these",
    "they", "thick", "thin", "third", "this", "those", "though", "three", "through",
    "throughout", "thru", "thus", "to", "together", "too", "top", "toward", "towards",
    "twelve", "twenty", "two", "un", "under", "until", "up", "upon", "us", "very", "via",
    "was", "we", "well", "were", "what", "whatever", "when", "whence", "whenever", "where",
    "whereafter", "whereas", "whereby", "wherein", "whereupon", "wherever", "whether",
    "which", "while", "whither", "who", "whoever", "whole", "whom", "whose", "why", "will",
    "with", "within", "without", "would", "yet", "you", "your", "yours", "yourself",
    "yourselves",
})


def _extract_ngrams(text: str) -> list[str]:
    unigrams = [t for t in TOKEN_RE.findall(text.lower()) if t not in _STOP_WORDS]
    if len(unigrams) < 2:
        return unigrams
    bigrams = [f"{unigrams[i]} {unigrams[i + 1]}" for i in range(len(unigrams) - 1)]
    return unigrams + bigrams


def _l2_normalize_rows(mat: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms = np.where(norms > 1e-12, norms, 1.0)
    return (mat / norms).astype(np.float32)


class LocalDenseEmbedder:
    """Zero-sklearn deterministic 128-dim dense embedder (Sublinear TF-IDF + Exact Gram SVD + L2).

    Eliminates ~2.5s scikit-learn/scipy cold-start import latency while preserving exact
    singular-vector LSA projections strictly in memory (CWE-502 safe, zero pickle).
    """

    def __init__(self, dim: int = EMBED_DIM, max_features: int = 4096) -> None:
        self.dim = dim
        self.max_features = max_features
        self.vocab: dict[str, int] = {}
        self.idf: np.ndarray | None = None
        self.components_t: np.ndarray | None = None  # shape (n_features, k)
        self.actual_dim: int = dim

    def fit_transform(self, texts: Sequence[str]) -> np.ndarray:
        n_docs = len(texts)
        if n_docs == 0:
            self.vocab = {}
            self.idf = None
            self.components_t = None
            return np.zeros((0, self.dim), dtype=np.float32)

        doc_counts: list[Counter[str]] = []
        total_tf: Counter[str] = Counter()
        df: Counter[str] = Counter()

        for txt in texts:
            cnt = Counter(_extract_ngrams(txt))
            doc_counts.append(cnt)
            total_tf.update(cnt)
            for term in cnt:
                df[term] += 1

        # Select top max_features deterministically (term freq desc, then lexicographical)
        top_terms = sorted(total_tf.keys(), key=lambda t: (-total_tf[t], t))[: self.max_features]
        self.vocab = {term: idx for idx, term in enumerate(top_terms)}
        n_features = len(top_terms)
        if n_features == 0:
            self.idf = np.zeros((0,), dtype=np.float32)
            self.components_t = np.zeros((0, self.dim), dtype=np.float32)
            return np.zeros((n_docs, self.dim), dtype=np.float32)

        # Smooth IDF matching sklearn TfidfVectorizer(smooth_idf=True, sublinear_tf=True)
        idf_arr = np.array(
            [math.log((1.0 + n_docs) / (1.0 + df[t])) + 1.0 for t in top_terms],
            dtype=np.float64,
        )
        self.idf = idf_arr

        # Build dense TF-IDF matrix (tiny for filing corpora: ~100-400 docs x <=4096 features)
        X = np.zeros((n_docs, n_features), dtype=np.float64)
        vocab = self.vocab
        for i, cnt in enumerate(doc_counts):
            for term, freq in cnt.items():
                j = vocab.get(term)
                if j is not None:
                    X[i, j] = (1.0 + math.log(freq)) * idf_arr[j]

        row_norms = np.linalg.norm(X, axis=1, keepdims=True)
        row_norms = np.where(row_norms > 1e-12, row_norms, 1.0)
        X /= row_norms

        target = max(1, min(self.dim, n_features - 1 if n_features > 1 else 1, n_docs - 1 if n_docs > 1 else 1))

        # Exact SVD via smaller Gram matrix (~0.6ms for N~100 vs 2,530ms sklearn import!)
        if n_docs <= n_features:
            gram = X @ X.T
            eigvals, eigvecs = np.linalg.eigh(gram)
            order = np.argsort(eigvals)[::-1][:target]
            s = np.sqrt(np.maximum(eigvals[order], 0.0))
            u_k = eigvecs[:, order]
            valid = s > 1e-10
            if np.any(valid):
                u_v = u_k[:, valid]
                s_v = s[valid]
                v_k = (u_v.T @ X) / s_v[:, None]  # (k_valid, n_features)
                reduced = (u_v * s_v[None, :]).astype(np.float32)
                self.components_t = v_k.T.astype(np.float32)
            else:
                reduced = np.zeros((n_docs, 1), dtype=np.float32)
                self.components_t = np.zeros((n_features, 1), dtype=np.float32)
        else:
            cov = X.T @ X
            eigvals, eigvecs = np.linalg.eigh(cov)
            order = np.argsort(eigvals)[::-1][:target]
            v_k = eigvecs[:, order]
            self.components_t = v_k.astype(np.float32)
            reduced = (X @ v_k).astype(np.float32)

        if reduced.shape[1] < self.dim:
            pad_r = np.zeros((n_docs, self.dim - reduced.shape[1]), dtype=np.float32)
            reduced = np.hstack([reduced, pad_r])
            pad_c = np.zeros((n_features, self.dim - self.components_t.shape[1]), dtype=np.float32)
            self.components_t = np.hstack([self.components_t, pad_c])

        self.actual_dim = self.dim
        return _l2_normalize_rows(reduced)

    def transform_one(self, text: str) -> np.ndarray:
        if self.components_t is None or self.idf is None:
            raise RuntimeError("LocalDenseEmbedder has not been fitted.")
        cnt = Counter(_extract_ngrams(text))
        vocab = self.vocab
        idf = self.idf
        indices: list[int] = []
        weights: list[float] = []
        norm_sq = 0.0
        for term, freq in cnt.items():
            j = vocab.get(term)
            if j is not None:
                w = (1.0 + math.log(freq)) * float(idf[j])
                indices.append(j)
                weights.append(w)
                norm_sq += w * w

        if not indices or norm_sq <= 1e-12:
            return np.zeros((self.dim,), dtype=np.float32)

        inv_norm = 1.0 / math.sqrt(norm_sq)
        w_arr = np.array([w * inv_norm for w in weights], dtype=np.float32)
        proj = w_arr @ self.components_t[indices]  # sparse-fast dot product!
        p_norm = float(np.linalg.norm(proj))
        if p_norm > 1e-12:
            proj = proj / p_norm
        return proj.astype(np.float32)

    def save(self, path: Path = INDEX_PATH) -> None:
        """No-op: index is deterministically rebuilt in memory to avoid unsafe pickle persistence."""
        _ = path

    @classmethod
    def load(cls, path: Path = INDEX_PATH) -> "LocalDenseEmbedder | None":
        """Never deserialize untrusted pickle artifacts; callers rebuild deterministically in memory."""
        _ = path
        return None
