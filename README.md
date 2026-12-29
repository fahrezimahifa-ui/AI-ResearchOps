# AI-ResearchOps

**Governed Financial RAG Copilot, `sqlglot` AST-Guarded Text-to-SQL Workbench, 55-Case Automated Eval Harness, OpenTelemetry Span Waterfall & Filing Tone Event Study**

![AI-ResearchOps Filing RAG Copilot](docs/screenshots/rag-copilot.png)

`AI-ResearchOps` is an end-to-end, cross-domain applied AI governance & financial research platform combining **Production AI/LLM Engineering (`Cached Hybrid BM25 + pgvector/SVD + RRF k=60 + SSE Streaming + OTel Tracing`)**, **Data Safety & Evaluation (`sqlglot AST Guard + 55+ Case Concurrent Harness`)**, and **Quantitative Finance (`Loughran-McDonald Tone vs Post-Filing CAR Event Study`)** in a single, zero-API-key reproducible monorepo.

Designed in a **Vercel / Linear Crisp Monochrome Light** aesthetic with Perplexity-style numbered citations and Calm-Product motion craft, `AI-ResearchOps` completes the Triple-Threat flagship trilogy alongside [`FinPulse-OS`](https://github.com/fahrezimahifa-ui/FinPulse-OS) (dark-mode OLAP quant terminal) and [`LedgerGuard`](https://github.com/fahrezimahifa-ui/LedgerGuard) (cool porcelain OLTP payment & risk console).

> **Deep-Dive Handbook:** Read [**docs/ARCHITECTURE_AND_THEORY.md**](docs/ARCHITECTURE_AND_THEORY.md) for 5 Mermaid architecture diagrams, LaTeX math (BM25Okapi, Cosine, RRF, MRR/NDCG@5, Loughran-McDonald polarity, OLS event study), **12 Architecture Decision Records (ADRs)**, honest limitations, and a glossary.

---

## Architecture

```mermaid
flowchart LR
    UI["Next.js 15 Research Desk\n(Monochrome Editorial Light,\nTypeScript, Tailwind v4, Custom SVG)"]
    API["FastAPI Core (:8002)\n(RAG, SQL Guard, Eval, Traces, Quant)"]
    RAG["Hybrid Retriever\n(BM25 + Dense SVD/pgvector\n+ RRF k=60 + Grounding Judge)"]
    AST["sqlglot AST Guard\n(7 Invariants + LIMIT 100\n+ Read-Only DB Lock)"]
    DB[("PostgreSQL 16 + pgvector (Prod)\nSQLite WAL + NumPy Vec (Local)")]
    EV["55-Case Golden Harness\n(35 RAG + 12 SQL + 8 Red-Team)"]
    OT["OTel Trace Waterfall\n(trace_runs + trace_spans)"]
    QS["Event Study Engine\n(LM Lexicon + OLS + CAR Drift)"]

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

### Key Layers
- **Dual-Mode Zero-Key Engine + Session BYOK:** Runs 100% locally with zero API keys (cached singleton BM25Okapi + 128-dim L2-normalized SVD dense vectors + deterministic extractive synthesis + unit-aware claim grounding judge). Optional Gemini API keys can be entered via `.env` or the browser-only **Settings (`sessionStorage`)** drawer (`X-Gemini-Api-Key` header, never logged or persisted server-side).
- **Streaming Unified Research Desk + BYOD/EDGAR Ingestion (`backend/app/routes_v2.py`):** `POST /api/rag/stream` streams staged events (`retrieving -> sql_lookup -> synthesizing -> verifying -> done`), combining cited prose with inline `sqlglot`-verified financial comparison tables, multi-turn threads, a **Hallucination Stress Test** toggle, **Slide-Over Full Filing Reader** (`/api/filings/{id}/chunks`), Markdown brief export, and BYOD `.txt`/`.md`/HTTPS SEC EDGAR ingestion with real Loughran-McDonald tone scoring.
- **Governed `sqlglot` AST Text-to-SQL (`backend/app/sql_guard/`):** Enforces 7 structural safety invariants (`single_statement`, `select_only_root` allowing read-only `UNION`/`INTERSECT`/`EXCEPT` while blocking implicit/explicit Cartesian joins, `allowlisted_tables`, `blocked_functions`, `subquery_depth_limit`, automatic `LIMIT 100` AST rewrite, and DB-level read-only locking). Interactive UI includes a collapsible **Schema & Click-to-Insert Explorer**, **Canonical SQL / LIMIT Diff Banner**, `Cmd+Enter` run, **Table / Chart toggle**, and formula-safe **Query Results CSV Export**.
- **55+ Case Concurrent Eval Harness (`backend/app/eval/`):** Streams live SSE progress across bounded concurrent workers (`BM25`, `Dense`, `Hybrid RRF`), supports **Run-vs-Run regression diffing**, `Pass`/`Miss` filtering, expandable case inspection (`Debug in Research`), custom test-case CRUD, and persisted `trace_id`/`config_json`.
- **OpenTelemetry Span Waterfall (`backend/app/telemetry/`):** Bounded SQL telemetry aggregates, hierarchical span waterfall, **Full I/O Payload** inspector, and **OTLP JSON** export (`/api/traces/{id}/otlp`).
- **Loughran-McDonald Filing Tone Event Study (`backend/app/quant/`):** Computes actual tone polarity and uncertainty directly from filing prose, running OLS regression, Pearson $r$, Spearman $\rho$, Welch $t$-test, and `t-1` to `t+20` CAR drift trajectories (with explicit synthetic benchmark CAR disclosure), filtered CSV exports, and an interactive **Lexicon-Highlighted Prose Drawer**.

---

## Workbench Showcase

| Governed Text-to-SQL & `sqlglot` AST Guard | 55-Case Automated Eval Harness |
| :---: | :---: |
| ![Text-to-SQL Guard](docs/screenshots/text-to-sql.png) | ![Eval Harness](docs/screenshots/eval-harness.png) |

| OpenTelemetry Span Waterfall | Filing Tone vs CAR Event Study |
| :---: | :---: |
| ![Trace Waterfall](docs/screenshots/trace-waterfall.png) | ![Event Study](docs/screenshots/event-study.png) |

---

## v2.0 Frontier Upgrade Summary *(2026-12-29, `feat/v2-frontier`)*

| Metric | v1.0.0 Baseline | v2.0 Frontier | Change |
| :--- | :---: | :---: | :---: |
| **Cold Boot `/api/health` (warm DB)** | `14,980.4 ms` | **`3,795.0 ms`** (`app.main` import `2.29 s`) | **`3.95×`** faster (eliminated `sklearn` + `scipy` + lazy `sqlglot`/`httpx`) |
| **`POST /api/rag/query` (cold / warm)** | `336.0 / 366.8 ms` | **`17.88 / 9.38 ms`** (`1.8 KB` gzip) | **`18.8×–39.1×`** faster (inverted BM25 postings + Gram-SVD + GZip) |
| **55-Case Golden Eval (`BM25` / `Dense` / `Hybrid` p50)** | `~10.6–11.3 ms` p95 | **`0.09 ms` / `0.18 ms` / `0.73 ms` p50** (`517 ms` full 55-case run) | Single-pass `retrieve_all_modes()` + exact NumPy Gram-SVD |
| **`GET /api/eval/latest`** | `25.0 ms` | **`5.90 ms` warm** (`3.7 KB` gzip) | **`4.2×`** faster; `80.6%` smaller payload |
| **Heavy Dependencies Removed** | `scikit-learn` + `scipy` + `pandas` + `local_embed_index.pkl` + `recharts` (`40 pkgs`) | **All removed** (pure-NumPy Gram-SVD + pure-Python exact Student-t/OLS/Spearman) | `~320 MB` lighter image; zero `sklearn`/`scipy` runtime imports |
| **Next.js Production Build & CLS** | Recharts bundle (`0.0943` mobile CLS) | **`22.2 kB` (`125 kB` First Load JS)**; CLS **`0.0006` desktop / `0.0017` mobile** | **`55.5×`** cleaner mobile CLS + kinetic SVG tooltips & gliding nav pill |
| **Automated Test Suite (`pytest`)** | `28/28` | **`34/34`** (runs in **`4.4 s`**) | Added v2 streaming, BYOD, SSRF, `UNION`, stress-test & OTLP tests |
| **Production Browser Errors** | — | **`0` console / `0` page / `0` failed requests** | Verified via `next start` Playwright QA (`⌘K`, Settings, `?tab=sql`) |

---

## Verified Benchmark Metrics *(2026-12-20 / v2.0 2026-12-29)*

- **Automated Test Suite (`pytest -v`):** **`34/34` passed** (corpus counts, API health, Hybrid RRF superiority, multi-issuer comparison fairness, citation coverage, unit-aware numeric grounding & hallucination stress test, all 8 adversarial SQL blocks + `UNION`/`INTERSECT`/`EXCEPT` + implicit Cartesian join block, automatic `LIMIT 100` rewrite, BYOD ingest/retrieve/delete + SSRF guard, concurrent SSE eval stream, run diffing & custom cases, event study invariants, trace waterfall + OTLP export, filtered CSV exports, and zero BYOK key leakage).
- **55-Case Golden Evaluation (`python benchmark/run_eval_benchmark.py`):** **`52/55` passed (`94.5%`)**
  - `BM25-Only`: Recall@5 **`0.9048`**, MRR **`0.9095`**, NDCG@5 **`0.8637`**, p50 **`0.09 ms`** (p95 **`0.20 ms`**)
  - `Dense-Only`: Recall@5 **`0.9095`**, MRR **`0.8724`**, NDCG@5 **`0.8493`**, p50 **`0.18 ms`** (p95 **`0.31 ms`**)
  - **`Hybrid RRF (k=60)`**: Recall@5 **`0.9524`**, MRR **`0.9357`**, NDCG@5 **`0.9101`**, p50 **`0.73 ms`** (p95 **`1.52 ms`**) (**`+4.29 pp` vs Dense**, **`+4.76 pp` vs BM25**)
  - **Claim Faithfulness:** **`1.0000`** (`0.0%` unsupported claims)
  - **Text-to-SQL Exact Execution Match:** **`12/12` (`100.0%`)**, p95 **`24.83 ms`**
  - **`sqlglot` Adversarial Block Rate:** **`8/8` (`100.0%`)**
- **Filing Tone Event Study (24 filings, curated dataset):**
  - **5D CAR:** Pearson `r = 0.8516`, `R² = 0.7251`, `p < 0.0001`, Long-Short Tercile Spread **`+4.513%`**
  - **20D CAR:** Pearson `r = 0.8528`, `R² = 0.7272`, `p < 0.0001`, Long-Short Tercile Spread **`+7.294%`**

---

## Trilogy Side-by-Side Port Map (Zero Conflict)

| Service | `FinPulse-OS` | `LedgerGuard` | `AI-ResearchOps` |
| :--- | :---: | :---: | :---: |
| **Next.js Frontend** | `http://localhost:3000` | `http://localhost:3001` | `http://localhost:3002` |
| **FastAPI Backend** | `http://127.0.0.1:8000` | `http://127.0.0.1:8001` | `http://127.0.0.1:8002` |
| **PostgreSQL (host)** | — | `localhost:5433` | `localhost:5434` (`pgvector`) |
| **Redis (host)** | — | `localhost:6380` | — |

All three flagship projects can run simultaneously on one workstation with zero port or volume collisions.

---

## Quickstart

### Option A — Local Development (Zero External Services)
```bash
# 1. Python environment, tests & benchmark
python -m venv .venv
.\.venv\Scripts\Activate.ps1            # macOS/Linux: source .venv/bin/activate
pip install -r backend/requirements.txt

cd backend && python -m pytest -v && cd ..
python benchmark/run_eval_benchmark.py

# 2. Start FastAPI backend (http://127.0.0.1:8002)
uvicorn app.main:app --app-dir backend --reload --port 8002

# 3. Start Next.js Research Desk (http://localhost:3002)
cd frontend && npm install && npm run dev
```

### Option B — Full Production Stack (PostgreSQL 16 + `pgvector` + Docker Compose)
```bash
docker compose up --build -d
```

### Option C — Cloud Deployment (Render + Vercel)
1. **Backend (Render):** Create a **New -> Blueprint** pointing to this repo. Render detects [`render.yaml`](render.yaml) and builds [`Dockerfile.backend`](Dockerfile.backend).
2. **Frontend (Vercel):** Import the repo with Root Directory set to `frontend/` and set `NEXT_PUBLIC_API_URL` to your Render service URL.

---

## Core API Endpoints

| Endpoint | Description |
| :--- | :--- |
| `GET /api/health` | Runtime mode, DB dialect (`sqlite+numpy_vec` or `postgresql+pgvector`), corpus counts |
| `GET /api/overview` | Executive rollup, latest 55-case eval metrics, trace percentiles & blocked SQL count |
| `GET /api/filings` | List of 12 issuers and 24 US/IDX corporate filings |
| `GET /api/filings/{filing_id}/chunks` | Section chunks and citation tags for any filing |
| `POST /api/rag/query` | Hybrid RRF / BM25 / Dense retrieval, memo synthesis, grounding verification & trace |
| `GET /api/sql/schema` | Allowlisted business schema, sample questions, and 6 red-team attack presets |
| `POST /api/sql/query` | NL-to-SQL or raw SQL validated through 7 `sqlglot` AST rules & read-only session |
| `GET /api/eval/latest` & `POST /api/eval/run` | Retrieve or execute live 55-case benchmark across all 3 retrieval modes |
| `GET /api/traces` & `GET /api/traces/{trace_id}` | List traces and fetch hierarchical span waterfall details |
| `GET /api/event-study` | OLS, Pearson, Spearman, Welch t-test & daily CAR drift (`market`, `window`) |
| `GET /api/exports/{dataset}.csv` | CSV downloads (`financials`, `event_study?market=&window=`, `eval_cases`, `traces`) |
| `POST /api/rag/stream` | SSE streaming unified RAG + optional `sqlglot`-verified SQL comparison table |
| `POST /api/filings/ingest` & `/ingest-url` | BYOD `.txt`/`.md` upload or HTTPS-allowlisted SEC EDGAR filing import |
| `DELETE /api/filings/{filing_id}` | Remove BYOD filings (seed corpus protected with `403`) & refresh cache |
| `POST /api/eval/stream` | Concurrent SSE streaming benchmark run with live progress events |
| `GET /api/eval/runs` & `/compare` | Run history and run-vs-run regression diffing |
| `GET\|POST\|DELETE /api/eval/custom-cases` | Manage user-defined RAG, SQL, and Security eval cases |
| `GET /api/traces/{trace_id}/otlp` | OpenTelemetry `resourceSpans` JSON export |
| `GET /api/event-study/filing/{filing_id}/prose` | Loughran-McDonald highlighted filing prose spans |

### Optional Cross-App & Security Env Vars
- `NEXT_PUBLIC_FINPULSE_URL`, `NEXT_PUBLIC_LEDGERGUARD_URL` — optional cross-app links (degrade cleanly solo).
- `AIRESEARCH_TRUST_PROXY_HEADERS` (`false` default; `true` in `docker/entrypoint.sh` behind reverse proxy).

---

## License

All Rights Reserved — View & Evaluation Only. See [`LICENSE`](LICENSE), [`NOTICE`](NOTICE), and [`CITATION.cff`](CITATION.cff).

Copyright (c) 2026 Fahrezi Baihaki Mahifa. Publicly readable for viewing and evaluation only; copying, redeploying, redistributing, or claiming authorship requires written permission. Earlier commits originally published under the MIT License remain subject to those terms only for those historical snapshots.
