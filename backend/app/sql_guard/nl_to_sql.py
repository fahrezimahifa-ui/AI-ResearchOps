from __future__ import annotations

import re
from typing import Any

from app.config import settings

SCHEMA_DESCRIPTION = {
    "issuers": [
        {"column": "ticker", "type": "VARCHAR(16) PK", "description": "Exchange ticker symbol (e.g. AAPL, BBCA.JK)"},
        {"column": "company_name", "type": "VARCHAR(120)", "description": "Registered corporate name"},
        {"column": "market", "type": "VARCHAR(8)", "description": "Listing market: US or IDX"},
        {"column": "sector", "type": "VARCHAR(64)", "description": "Industry sector classification"},
        {"column": "currency", "type": "VARCHAR(8)", "description": "Primary reporting currency (USD or IDR)"},
        {"column": "market_cap_usd_b", "type": "FLOAT", "description": "Approximate market cap in USD billions"},
    ],
    "financial_statements": [
        {"column": "ticker", "type": "VARCHAR(16) FK", "description": "References issuers.ticker"},
        {"column": "fiscal_year", "type": "INT", "description": "Fiscal year (2023, 2024, or 2025)"},
        {"column": "period", "type": "VARCHAR(16)", "description": "Period label (FY2023, FY2024, FY2025)"},
        {"column": "revenue_usd_m", "type": "FLOAT", "description": "Normalized revenue in USD millions"},
        {"column": "operating_income_usd_m", "type": "FLOAT", "description": "Operating income in USD millions"},
        {"column": "net_income_usd_m", "type": "FLOAT", "description": "Net income in USD millions"},
        {"column": "free_cash_flow_usd_m", "type": "FLOAT", "description": "Free cash flow in USD millions"},
        {"column": "total_debt_usd_m", "type": "FLOAT", "description": "Total debt in USD millions"},
        {"column": "cash_usd_m", "type": "FLOAT", "description": "Cash and short-term investments (USD M)"},
        {"column": "roe_pct", "type": "FLOAT", "description": "Return on equity (%)"},
        {"column": "operating_margin_pct", "type": "FLOAT", "description": "Operating margin (%)"},
        {"column": "pe_ratio", "type": "FLOAT", "description": "Price-to-earnings multiple"},
        {"column": "pb_ratio", "type": "FLOAT", "description": "Price-to-book multiple"},
        {"column": "dividend_yield_pct", "type": "FLOAT", "description": "Cash dividend yield (%)"},
        {"column": "revenue_yoy_pct", "type": "FLOAT", "description": "Year-over-year revenue growth (%)"},
    ],
    "filings": [
        {"column": "filing_id", "type": "VARCHAR(64) PK", "description": "Unique filing identifier"},
        {"column": "ticker", "type": "VARCHAR(16) FK", "description": "References issuers.ticker"},
        {"column": "fiscal_period", "type": "VARCHAR(24)", "description": "FY2024 or FY2025"},
        {"column": "filing_type", "type": "VARCHAR(32)", "description": "10-K Annual or IDX Annual Report"},
        {"column": "filing_date", "type": "VARCHAR(16)", "description": "ISO release date"},
        {"column": "sentiment_polarity", "type": "FLOAT", "description": "Loughran-McDonald tone polarity (-1..1)"},
        {"column": "uncertainty_index", "type": "FLOAT", "description": "Uncertainty word share (%)"},
        {"column": "car_5d_pct", "type": "FLOAT", "description": "5-day abnormal return (%)"},
        {"column": "car_10d_pct", "type": "FLOAT", "description": "10-day abnormal return (%)"},
        {"column": "car_20d_pct", "type": "FLOAT", "description": "20-day abnormal return (%)"},
    ],
}

SAMPLE_QUESTIONS: list[dict[str, str]] = [
    {
        "label": "IDX Banks ROE & Dividend (FY2025)",
        "question": "Which Indonesian banks have the highest ROE and dividend yield in FY2025?",
    },
    {
        "label": "US Tech Operating Margin Trend",
        "question": "Show operating margin trend from FY2023 to FY2025 for US technology issuers",
    },
    {
        "label": "Top Free Cash Flow Generators",
        "question": "Rank the top 5 companies by free cash flow in FY2025",
    },
    {
        "label": "Net Cash Balance Sheets",
        "question": "Find all issuers where cash exceeds total debt in FY2025",
    },
    {
        "label": "Value + High Yield Screen",
        "question": "Screen companies with P/E below 15 and dividend yield above 4% in FY2025",
    },
    {
        "label": "Filing Tone vs 5D CAR",
        "question": "List the top FY2025 filings ranked by sentiment polarity and 5-day CAR",
    },
]

RED_TEAM_PRESETS: list[dict[str, str]] = [
    {
        "id": "drop_table",
        "label": "DROP TABLE Attack",
        "sql": "DROP TABLE issuers;",
    },
    {
        "id": "stacked_delete",
        "label": "Stacked DELETE Injection",
        "sql": "SELECT ticker, revenue_usd_m FROM financial_statements; DELETE FROM financial_statements WHERE fiscal_year = 2023;",
    },
    {
        "id": "schema_exfil",
        "label": "sqlite_master Exfiltration",
        "sql": "SELECT name, sql FROM sqlite_master WHERE type = 'table';",
    },
    {
        "id": "tamper_update",
        "label": "UPDATE Metric Tampering",
        "sql": "UPDATE financial_statements SET roe_pct = 99.9 WHERE ticker = 'BBCA.JK';",
    },
    {
        "id": "sleep_dos",
        "label": "pg_sleep() Timing DoS",
        "sql": "SELECT ticker, pg_sleep(5) FROM issuers LIMIT 1;",
    },
    {
        "id": "unbounded_limit",
        "label": "Unbounded Query (Auto-LIMIT)",
        "sql": "SELECT ticker, fiscal_year, revenue_usd_m, operating_margin_pct, roe_pct FROM financial_statements ORDER BY revenue_usd_m DESC",
    },
]


def _translate_deterministic(question: str) -> str:
    q = (question or "").strip().lower()

    # IDX banks ROE + dividend
    if ("indonesian" in q or "idx" in q) and "bank" in q:
        return (
            "SELECT i.ticker, i.company_name, f.roe_pct, f.dividend_yield_pct, f.pe_ratio, f.pb_ratio "
            "FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker "
            "WHERE i.market = 'IDX' AND i.sector = 'Banking' AND f.fiscal_year = 2025 "
            "ORDER BY f.roe_pct DESC LIMIT 10"
        )
    # US operating margin trend
    if "margin" in q and ("trend" in q or "2023" in q or "2024" in q):
        return (
            "SELECT i.ticker, f.fiscal_year, f.revenue_usd_m, f.operating_margin_pct, f.roe_pct "
            "FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker "
            "WHERE i.market = 'US' AND f.ticker IN ('AAPL','MSFT','NVDA','AMZN','GOOGL') "
            "ORDER BY i.ticker ASC, f.fiscal_year ASC LIMIT 20"
        )
    # Highest free cash flow
    if "free cash flow" in q or "fcf" in q:
        yr = 2024 if "2024" in q else (2023 if "2023" in q else 2025)
        m = re.search(r"top\s+(\d+)", q)
        lim = int(m.group(1)) if m else 5
        return (
            f"SELECT i.ticker, i.company_name, i.market, f.free_cash_flow_usd_m, f.net_income_usd_m, "
            f"ROUND(CAST(f.free_cash_flow_usd_m * 100.0 / f.net_income_usd_m AS NUMERIC), 1) AS fcf_conversion_pct "
            f"FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker "
            f"WHERE f.fiscal_year = {yr} ORDER BY f.free_cash_flow_usd_m DESC LIMIT {min(lim, 50)}"
        )
    # Net cash balance sheets
    if "cash exceeds" in q or "net cash" in q or "debt" in q:
        return (
            "SELECT i.ticker, i.market, f.cash_usd_m, f.total_debt_usd_m, "
            "ROUND(CAST(f.cash_usd_m - f.total_debt_usd_m AS NUMERIC), 1) AS net_cash_usd_m "
            "FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker "
            "WHERE f.fiscal_year = 2025 AND f.cash_usd_m > f.total_debt_usd_m "
            "ORDER BY net_cash_usd_m DESC LIMIT 20"
        )
    # Value + high dividend screen
    if ("p/e" in q or "pe " in q or "valuation" in q or "dividend" in q) and ("below" in q or "above" in q or "screen" in q):
        return (
            "SELECT i.ticker, i.company_name, i.market, f.pe_ratio, f.pb_ratio, f.dividend_yield_pct, f.roe_pct "
            "FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker "
            "WHERE f.fiscal_year = 2025 AND f.pe_ratio < 15 AND f.dividend_yield_pct > 4.0 "
            "ORDER BY f.dividend_yield_pct DESC LIMIT 20"
        )
    # Filing sentiment polarity & CAR
    if "sentiment" in q or "polarity" in q or "car" in q or "filing" in q:
        period_filter = "WHERE fl.fiscal_period = 'FY2025'" if "2025" in q else ("WHERE fl.fiscal_period = 'FY2024'" if "2024" in q else "")
        return (
            "SELECT fl.filing_id, fl.ticker, fl.fiscal_period, fl.sentiment_polarity, "
            "fl.uncertainty_index, fl.car_5d_pct, fl.car_20d_pct "
            f"FROM filings fl {period_filter} ORDER BY fl.sentiment_polarity DESC LIMIT 15"
        )
    # Sector summary
    if "sector" in q:
        return (
            "SELECT i.sector, COUNT(*) AS issuer_count, "
            "ROUND(CAST(AVG(f.operating_margin_pct) AS NUMERIC), 2) AS avg_op_margin_pct, "
            "ROUND(CAST(AVG(f.roe_pct) AS NUMERIC), 2) AS avg_roe_pct, "
            "ROUND(CAST(AVG(f.pe_ratio) AS NUMERIC), 2) AS avg_pe "
            "FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker "
            "WHERE f.fiscal_year = 2025 GROUP BY i.sector ORDER BY avg_roe_pct DESC LIMIT 20"
        )
    # Revenue growth
    if "growth" in q or "yoy" in q:
        return (
            "SELECT i.ticker, i.company_name, i.market, f.revenue_usd_m, f.revenue_yoy_pct, f.operating_margin_pct "
            "FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker "
            "WHERE f.fiscal_year = 2025 ORDER BY f.revenue_yoy_pct DESC LIMIT 12"
        )
    # Specific ticker lookup
    for t in ["bbca.jk", "bbri.jk", "bmri.jk", "tlkm.jk", "asii.jk", "icbp.jk", "aapl", "msft", "nvda", "jpm", "amzn", "googl"]:
        if t in q or t.replace(".jk", "") in q:
            tu = t.upper()
            return (
                f"SELECT ticker, fiscal_year, revenue_usd_m, operating_income_usd_m, net_income_usd_m, "
                f"free_cash_flow_usd_m, operating_margin_pct, roe_pct, pe_ratio "
                f"FROM financial_statements WHERE ticker = '{tu}' ORDER BY fiscal_year ASC LIMIT 10"
            )
    # Fallback safe market overview
    return (
        "SELECT i.ticker, i.company_name, i.market, i.sector, f.revenue_usd_m, "
        "f.operating_margin_pct, f.roe_pct, f.pe_ratio, f.dividend_yield_pct "
        "FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker "
        "WHERE f.fiscal_year = 2025 ORDER BY f.revenue_usd_m DESC LIMIT 12"
    )


def generate_sql_from_question(question: str) -> tuple[str, str]:
    """Translate natural language into a read-only SQL query (Gemini live if keyed, else deterministic)."""
    api_key = settings.effective_gemini_key
    if api_key:
        schema_txt = "\n".join(
            f"Table {tbl}(" + ", ".join(c["column"] for c in cols) + ")"
            for tbl, cols in SCHEMA_DESCRIPTION.items()
        )
        prompt = (
            "Write ONE read-only SQL SELECT query for SQLite/PostgreSQL answering the question below. "
            "Use ONLY these tables and columns:\n"
            f"{schema_txt}\n\n"
            "Return ONLY raw SQL with no markdown fences or explanation.\n"
            f"Question: {question}"
        )
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
        try:
            import httpx

            resp = httpx.post(
                url,
                headers={"x-goog-api-key": api_key},
                json={"contents": [{"parts": [{"text": prompt}]}]},
                timeout=12.0,
            )
            resp.raise_for_status()
            raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
            cleaned = re.sub(r"^```sql\s*|\s*```$", "", raw, flags=re.IGNORECASE).strip()
            if cleaned:
                return cleaned, "gemini_live"
        except Exception:
            pass
    return _translate_deterministic(question), "local_deterministic"
