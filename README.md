# AI-ResearchOps

**Governed Financial RAG Copilot, `sqlglot` AST-Guarded Text-to-SQL Workbench, 55-Case Automated Eval Harness, OpenTelemetry Span Waterfall & Filing Tone Event Study**

![AI-ResearchOps Filing RAG Copilot](docs/screenshots/rag-copilot.png)

`AI-ResearchOps` is an end-to-end, cross-domain applied AI governance & financial research platform combining **Production AI/LLM Engineering (`Hybrid BM25 + pgvector/SVD + RRF k=60 + OTel Tracing`)**, **Data Safety & Evaluation (`sqlglot AST Guard + 55-Case Golden Harness`)**, and **Quantitative Finance (`Loughran-McDonald Tone vs Post-Filing CAR Event Study`)** in a single, zero-API-key reproducible monorepo.

Designed in a **Vercel / Linear Crisp Monochrome Light** aesthetic with Perplexity-style numbered citations and Calm-Product motion craft, `AI-ResearchOps` completes the Triple-Threat flagship trilogy alongside [`FinPulse-OS`](https://github.com/fahrezimahifa-ui/FinPulse-OS) (dark-mode OLAP quant terminal) and [`LedgerGuard`](https://github.com/fahrezimahifa-ui/LedgerGuard) (cool porcelain OLTP payment & risk console).

> **Deep-Dive Handbook:** Read [**docs/ARCHITECTURE_AND_THEORY.md**](docs/ARCHITECTURE_AND_THEORY.md) for 5 Mermaid architecture diagrams, LaTeX math (BM25Okapi, Cosine, RRF, MRR/NDCG@5, Loughran-McDonald polarity, OLS event study), **12 Architecture Decision Records (ADRs)**, honest limitations, and a glossary.

---

## Architecture

```mermaid
flowchart LR
    UI["Next.js 15 Research Desk\n(Paper & Ink Light Mode,\nTypeScript, Tailwind v4, Recharts)"]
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
- **Dual-Mode Zero-Key Engine:** Runs 100% locally with zero API keys (BM25Okapi + 128-dim L2-normalized SVD dense vectors + deterministic extractive synthesis + lexical/numeric claim grounding judge). Setting `GEMINI_API_KEY` upgrades synthesis and NL-to-SQL transparently to `gemini-2.5-flash`.
- **US + IDX Blue-Chip Corpus (`12` Issuers, `36` Statements, `24` Filings, `120` Chunks):** Balanced coverage across US (`AAPL`, `MSFT`, `NVDA`, `JPM`, `AMZN`, `GOOGL`) and IDX (`BBCA.JK`, `BBRI.JK`, `BMRI.JK`, `TLKM.JK`, `ASII.JK`, `ICBP.JK`) covering FY2023–FY2025 normalized financials and multi-section filings (`MD&A`, `Segment Performance`, `Risk Factors`, `Capital Allocation`, `Guidance & Outlook`).
- **Governed `sqlglot` AST Text-to-SQL (`backend/app/sql_guard/`):** Enforces 7 structural safety invariants (`single_statement`, `select_only_root`, `allowlisted_tables`, `blocked_functions`, `subquery_depth_limit`, automatic `LIMIT 100` AST rewrite, and database-level read-only session locking). Blocks DDL/DML/exfiltration/DoS attacks before touching a cursor.
- **55-Case Automated Eval Harness (`backend/app/eval/`):** Runs live ablations comparing `BM25-only`, `Dense-only`, and `Hybrid RRF` across 35 RAG queries (`Recall@5`, `MRR`, `NDCG@5`, latency), 12 exact-execution-match SQL cases, and 8 adversarial injection attacks.
- **OpenTelemetry Span Waterfall (`backend/app/telemetry/`):** Persists hierarchical W3C-style trace IDs, span offsets, durations, token usage, cost estimates, and safety verdicts inspectable interactively from any module.
- **Loughran-McDonald Filing Tone Event Study (`backend/app/quant/`):** Computes actual sentiment polarity and uncertainty index directly from seeded filing prose, running OLS regression, Pearson $r$, Spearman $\rho$, Welch $t$-test, and `t-1` to `t+20` CAR drift trajectories across `ALL`, `US`, and `IDX` universes.

---

## Workbench Showcase

| Governed Text-to-SQL & `sqlglot` AST Guard | 55-Case Automated Eval Harness |
| :---: | :---: |
| ![Text-to-SQL Guard](docs/screenshots/text-to-sql.png) | ![Eval Harness](docs/screenshots/eval-harness.png) |

| OpenTelemetry Span Waterfall | Filing Tone vs CAR Event Study |
| :---: | :---: |
| ![Trace Waterfall](docs/screenshots/trace-waterfall.png) | ![Event Study](docs/screenshots/event-study.png) |

---

## Verified Benchmark Metrics *(2026-12-20)*

- **Automated Test Suite (`pytest -v`):** **`23/23` passed** (corpus counts, API health, Hybrid RRF superiority, multi-issuer comparison fairness, citation coverage, grounding judge catching unsupported claims, all 8 adversarial SQL blocks with zero premature `LIMIT` injection, automatic `LIMIT 100` rewrite on safe unbounded queries, full 55-case eval, event study invariants, trace waterfall, and 4 CSV exports).
- **55-Case Golden Evaluation (`python benchmark/run_eval_benchmark.py`):** **`52/55` passed (`94.5%`)**
  - `BM25-Only`: Recall@5 **`0.9048`**, MRR **`0.9095`**, NDCG@5 **`0.8637`**, p95 **`11.26 ms`**
  - `Dense-Only`: Recall@5 **`0.9095`**, MRR **`0.8724`**, NDCG@5 **`0.8493`**, p95 **`10.81 ms`**
  - **`Hybrid RRF (k=60)`**: Recall@5 **`0.9524`**, MRR **`0.9357`**, NDCG@5 **`0.9101`**, p95 **`10.61 ms`** (**`+4.29 pp` vs Dense**, **`+4.76 pp` vs BM25**)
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
| `GET /api/exports/{dataset}.csv` | CSV downloads (`financials`, `event_study`, `eval_cases`, `traces`) |

---

## License

All Rights Reserved — View & Evaluation Only. See [`LICENSE`](LICENSE), [`NOTICE`](NOTICE), and [`CITATION.cff`](CITATION.cff).

Copyright (c) 2026 Fahrezi Baihaki Mahifa. Publicly readable for viewing and evaluation only; copying, redeploying, redistributing, or claiming authorship requires written permission. Earlier commits originally published under the MIT License remain subject to those terms only for those historical snapshots.
