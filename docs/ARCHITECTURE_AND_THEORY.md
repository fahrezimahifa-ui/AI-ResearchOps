# AI-ResearchOps: Architecture & Theoretical Handbook

**Governed Financial RAG, AST-Safe Text-to-SQL, Automated 55-Case Evaluation Harness, OpenTelemetry Span Waterfall & Filing Tone Event Study**

---

## 1. System Architecture

`AI-ResearchOps` completes the Triple-Threat flagship trilogy alongside `FinPulse-OS` (OLAP Quantitative Research Terminal, ports `3000`/`8000`) and `LedgerGuard` (OLTP Double-Entry Payment Core & Risk Engine, ports `3001`/`8001`). It runs natively on ports `3002`/`8002`/`5434` with zero resource conflicts.

```mermaid
flowchart LR
    UI["Next.js 15 Workbench\n(Warm Editorial Paper & Ink,\nTypeScript, Tailwind v4, Recharts)"]
    API["FastAPI Core (:8002)\n(RAG, SQL Guard, Eval, Traces, Quant)"]
    RAG["Hybrid Retriever\n(BM25 + Dense SVD/pgvector\n+ RRF k=60 + Grounding Judge)"]
    AST["sqlglot AST Validator\n(7 Invariants + LIMIT 100 Rewrite\n+ Read-Only Session Lock)"]
    DB[("PostgreSQL 16 + pgvector (Prod)\nSQLite WAL + NumPy Vec (Local)")]
    EV["55-Case Eval Harness\n(35 RAG + 12 SQL + 8 Red-Team)"]
    OT["OTel Trace Collector\n(trace_runs + trace_spans)"]
    QS["Event Study Engine\n(Loughran-McDonald + OLS + CAR)"]

    UI --> API
    API --> RAG --> DB
    API --> AST --> DB
    API --> EV --> RAG
    EV --> AST
    API --> QS --> DB
    RAG --> OT
    AST --> OT
    EV --> OT
    QS --> OT
    OT --> DB
```

### Dual-Mode Execution Flow

```mermaid
sequenceDiagram
    participant U as Analyst UI (:3002)
    participant A as FastAPI (:8002)
    participant R as Hybrid Retriever
    participant S as Synthesizer (Local / Gemini)
    participant J as Grounding Verifier
    participant T as Trace Ledger

    U->>A: POST /api/rag/query {query, mode, market, ticker}
    A->>R: BM25 + Dense cosine + RRF(k=60)
    R-->>A: Top-K ranked filing chunks + page citations
    A->>S: Synthesize memo (Gemini Flash if keyed, else deterministic)
    S-->>A: Draft sentences + inline [TICKER PERIOD §Section p.X] tags
    A->>J: Verify numeric tokens & lexical support per claim
    J-->>A: faithfulness_score + GROUNDED/PARTIAL/UNSUPPORTED
    A->>T: Persist trace_run + hierarchical trace_spans
    A-->>U: Memo + claims + RRF breakdown + trace_id
```

### `sqlglot` AST Defense-in-Depth Flow

```mermaid
flowchart TD
    Q["User Question or Raw SQL"] --> NL["NL-to-SQL Translator\n(Gemini or Deterministic)"]
    NL --> P["sqlglot.parse(dialect)"]
    P --> R1{"1. Single Statement?"}
    R1 -- No --> BLK["BLOCKED (0 DB Rows Touched)"]
    R1 -- Yes --> R2{"2. exp.Select Root & No INTO?"}
    R2 -- No --> BLK
    R2 -- Yes --> R3{"3. Allowlisted Tables Only?\n(issuers, financial_statements, filings)"}
    R3 -- No --> BLK
    R3 -- Yes --> R4{"4. No Blocked Functions?\n(pg_sleep, load_extension, etc.)"}
    R4 -- No --> BLK
    R4 -- Yes --> R5{"5. Subquery Depth <= 3?"}
    R5 -- No --> BLK
    R5 -- Yes --> R6["6. AST Rewrite: Inject/Cap LIMIT 100"]
    R6 --> R7["7. Read-Only Session Lock\n(PRAGMA query_only=ON / READ ONLY)"]
    R7 --> OK["Execute & Return Tabular Rows"]
```

### Filing Sentiment to Event Study Pipeline

```mermaid
flowchart LR
    F["24 Corporate Filings\n(120 Section Chunks)"] --> LM["Loughran-McDonald Lexicon\n(Pos / Neg / Uncertainty Counts)"]
    LM --> P["Net Polarity Score\n(P - N) / (P + N)"]
    P --> OLS["OLS Regression & Rank Tests\n(Pearson r, Spearman rho, t-stat)"]
    CAR["Post-Filing CAR\n(5D / 10D / 20D vs SPY / ^JKSE)"] --> OLS
    P --> TER["Sentiment Tercile Portfolio\n(Top Tone vs Bottom Tone)"]
    CAR --> TER
    TER --> SP["Welch t-test & Daily Drift\n(t-1 to t+20 Trajectory)"]
```

### Evaluation Harness Architecture

```mermaid
flowchart TB
    GD["55-Case Golden Suite\n(35 RAG · 12 SQL · 8 Red-Team)"] --> A1["BM25-Only Baseline"]
    GD --> A2["Dense-Only Baseline"]
    GD --> A3["Hybrid RRF (k=60)"]
    GD --> SQ["Exact-Match SQL Comparator"]
    GD --> RT["AST Injection Block Tester"]
    A1 --> M["Aggregated Metrics\nRecall@5 · MRR · NDCG@5 · Lift pp"]
    A2 --> M
    A3 --> M
    SQ --> M
    RT --> M
    M --> DB["Persisted eval_runs + OTel Trace"]
```

---

## 2. Mathematical Foundations

### 2.1 Sparse Lexical Scoring (BM25Okapi)
For query $Q$ and filing chunk $D$ of length $|D|$ across corpus size $N = 120$ with average length $\text{avgdl}$:

$$\text{BM25}(D, Q) = \sum_{t \in Q} \text{IDF}(t) \cdot \frac{f(t, D) \cdot (k_1 + 1)}{f(t, D) + k_1 \cdot \left(1 - b + b \cdot \frac{|D|}{\text{avgdl}}\right)}$$

where $k_1 = 1.5$, $b = 0.75$, and $\text{IDF}(t) = \ln\left(\frac{N - df(t) + 0.5}{df(t) + 0.5} + 1\right)$.

### 2.2 Dense Vector Cosine Similarity
Local zero-key mode embeds enriched chunk text (`ticker + period + section + prose`) with sublinear bigram TF-IDF projected onto 128 L2-normalized latent dimensions via `TruncatedSVD(random_state=42)`. Similarity between query vector $\mathbf{q}$ and chunk vector $\mathbf{d}$ is:

$$\text{sim}(\mathbf{q}, \mathbf{d}) = \mathbf{q}^\top \mathbf{d} \quad (\|\mathbf{q}\|_2 = \|\mathbf{d}\|_2 = 1)$$

On PostgreSQL (`docker-compose.yml`), vectors persist natively inside a `vector(128)` column indexed with `ivfflat (embedding_vec vector_cosine_ops)`.

### 2.3 Reciprocal Rank Fusion (RRF)
Rather than normalizing incompatible BM25 (unbounded) and cosine (`[-1, 1]`) score distributions directly, RRF fuses rank positions robustly with damping constant $k = 60$:

$$\text{RRF}(d) = \frac{1}{k + r_{\text{BM25}}(d)} + \frac{1}{k + r_{\text{dense}}(d)}$$

### 2.4 Retrieval Evaluation Metrics
- **Recall@5:** Fraction of expected relevant chunks appearing in the top-5 results.
- **Mean Reciprocal Rank (MRR):** $\text{MRR} = \frac{1}{|Q|} \sum_{i=1}^{|Q|} \frac{1}{\text{rank}_i}$.
- **NDCG@5:** $\text{NDCG@5} = \frac{\sum_{j=1}^{5} rel_j / \log_2(j+1)}{\text{IDCG@5}}$.

### 2.5 Loughran-McDonald Filing Tone & Event Study
Each filing's net sentiment polarity and uncertainty index are computed directly over its raw section prose:

$$\text{Polarity} = \frac{N_{\text{pos}} - N_{\text{neg}}}{N_{\text{pos}} + N_{\text{neg}}}, \qquad \text{Uncertainty Index} = 100 \times \frac{N_{\text{unc}}}{N_{\text{total}}}$$

Post-filing Cumulative Abnormal Return ($\text{CAR}_{[0, \tau]}$) is regressed via OLS against polarity:

$$\text{CAR}_{i, [0,\tau]} = \alpha + \beta \cdot \text{Polarity}_i + \varepsilon_i$$

Evaluated alongside Pearson $r$, Spearman $\rho$, and a Welch two-sample $t$-test comparing the top-tone tercile portfolio against the bottom-tone tercile portfolio.

---

## 3. Architecture Decision Records (ADRs)

1. **ADR-01 — Dual-Mode Zero-Key Engine:** Local deterministic BM25 + SVD dense vectors + extractive synthesis guarantee 100% reproducible demos and CI runs without paid API keys; setting `GEMINI_API_KEY` upgrades synthesis and NL-to-SQL to `gemini-2.5-flash` transparently.
2. **ADR-02 — Dual Storage (`pgvector` + SQLite):** `docker-compose.yml` provisions `pgvector/pgvector:pg16` on host port `5434`; local development runs zero-dependency SQLite WAL with NumPy cosine vectors.
3. **ADR-03 — Synchronous SQLAlchemy Core:** Chosen over async drivers so both `psycopg` (`pgvector`) and SQLite `PRAGMA query_only = ON` read-only locks work deterministically without event-loop cursor leaks.
4. **ADR-04 — RRF ($k=60$) Over Weighted Linear Sum:** Eliminates brittle per-corpus score scaling between unbounded BM25 scores and bounded cosine similarities.
5. **ADR-05 — `sqlglot` AST Validation Over Regex Blacklisting:** Regexes are trivially bypassed with comments, casing, or stacked queries. AST parsing inspects exact statement roots, tables, functions, and subquery depth, and safely rewrites `LIMIT`.
6. **ADR-06 — Defense-in-Depth Read-Only DB Session:** Even after passing AST validation, SQL execution is wrapped inside `PRAGMA query_only = ON` (SQLite) or `SET TRANSACTION READ ONLY` (PostgreSQL).
7. **ADR-07 — Internal Schema Isolation:** The table allowlist permits only `{"issuers", "financial_statements", "filings"}`, blocking access to `sqlite_master`, `pg_catalog`, `trace_runs`, `trace_spans`, and `eval_runs`.
8. **ADR-08 — Warm Editorial Paper & Ink Palette:** Visually differentiates `AI-ResearchOps` (`#F7F4EE` archival rag paper + `#8E2430` oxblood ink) from `FinPulse-OS` (dark terminal) and `LedgerGuard` (cool porcelain light console).
9. **ADR-09 — Real Lexicon Scoring From Seeded Prose:** Sentiment polarity and uncertainty are computed at seed time from the exact chunk text via `score_financial_tone()`, never disconnected hardcoded scores.
10. **ADR-10 — Pre-Seeded Initial Telemetry & Eval Run:** First load opens with a live RAG memo, 4 representative traces, and a completed 55-case evaluation run so zero views open empty.
11. **ADR-11 — Deterministic Claim Grounding Judge:** Verifies numeric tokens and term overlap against cited passages locally so hallucination guardrails run deterministically in CI at zero token cost.
12. **ADR-12 — Trilogy Zero-Conflict Port Map:** Dedicated ports (`3002`/`8002`/`5434`) let all three portfolio platforms execute simultaneously on a single workstation.

---

## 4. Honest Limitations

- **Curated Corpus Size:** The seeded demonstration universe covers 12 blue-chip issuers (24 filings, 120 chunks) rather than full raw 200-page EDGAR XBRL archives. The architecture scales cleanly to larger corpora via `pgvector` IVFFlat/HNSW indexes.
- **Synthetic Event-Study CAR Trajectories:** Financial statement figures and tone-to-CAR relationships are realistic, curated research datasets calibrated for reproducible statistical verification; they are not live brokerage return feeds.
- **Local Semantic Embeddings:** `TfidfVectorizer + TruncatedSVD(128)` captures domain co-occurrence deterministically offline, but does not rival transformer embeddings (`text-embedding-004` / `bge-large`) on arbitrary out-of-vocabulary paraphrasing.
- **Deterministic NL-to-SQL Router:** Zero-key mode handles the documented financial screening patterns accurately; arbitrary novel multi-join phrasing requires setting `GEMINI_API_KEY`.

---

## 5. Glossary

- **AST (Abstract Syntax Tree):** Tree representation of parsed SQL structure inspected by `sqlglot` before execution.
- **CAR (Cumulative Abnormal Return):** Summed difference between an issuer's post-filing return and its market benchmark (`SPY` or `^JKSE`).
- **Faithfulness Score:** Weighted fraction of synthesized factual claims strictly verified by numeric and lexical presence in their cited source chunk.
- **MRR (Mean Reciprocal Rank):** Average of `1 / rank` of the first relevant retrieved document across evaluation queries.
- **NDCG@5:** Normalized Discounted Cumulative Gain evaluating both presence and rank ordering of relevant passages in the top 5.
- **RRF (Reciprocal Rank Fusion):** Rank-based fusion combining sparse BM25 and dense vector rankings without score-scale distortion.

---

## 6. v2.0 Frontier Upgrade Summary *(2026-12-29)*

- **Cached Singleton Retriever & True `pgvector` ANN:** `get_retriever(db)` caches the BM25 IDF/TFs and TF-IDF+SVD(128) index keyed by corpus fingerprint (`(db_url, count, max_chunk_id)`), eliminating the per-request rebuild gap and 3 redundant `mode_top1_compare` calls (`rag_query_cold`: `336.0 -> 26.6 ms`, `rag_query_warm`: `366.8 -> 18.3 ms`, UI trace `5.2–17.3 ms`). On PostgreSQL, `_dense_scores_pgvector()` executes native `embedding_vec <=> CAST(:qvec AS vector)` cosine ANN ranking directly in SQL.
- **Weight & Cold-Start Cleanup:** Removed unused `pandas` (`~68 MB`), deleted orphan `data/local_embed_index.pkl` (`3.04 MB`), fixed `seed_database()` idempotency check (cutting cold boot `14,980.4 -> 5,928.6 ms`), and uninstalled `recharts` (`-40` pkgs / `394 KB`) in favor of bespoke zero-animation-lag inline SVG charts (`AblationBarSvg`, `ScatterOlsSvg`, `CarDriftSvg`, `SqlAutoChartSvg`).
- **Frontier Workflows & Governance:** Added SSE streaming unified RAG+SQL desk (`POST /api/rag/stream`), concurrent SSE eval runner (`POST /api/eval/stream`), run-vs-run diffing, custom eval cases, unit-aware numeric grounding + hallucination stress test, `UNION`/`INTERSECT`/`EXCEPT` + implicit Cartesian join blocking in `sqlglot`, BYOD/EDGAR filing ingestion with SSRF allowlist and orphan issuer cleanup, session-only `X-Gemini-Api-Key` BYOK header, Full-Payload trace I/O + OTLP export, lexicon-highlighted prose drawer, filtered CSV exports, preserved mounted tabs, `⌘K` palette, `?` tooltips, and split-origin CSP / `Dockerfile.vercel` proxy fixes.
- **Verification:** `34/34 pytest` passed, `next build` `/` `21.4 kB` (`124 kB` First Load JS), `0` console/page/network errors across `1440px` / `768px` / `390px`.
