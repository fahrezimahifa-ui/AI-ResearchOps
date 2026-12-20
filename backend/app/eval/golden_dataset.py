from __future__ import annotations

from typing import Any

# 35 RAG Retrieval & Grounding cases:
#   - 12 lexical / exact-metric queries
#   - 12 conceptual / paraphrased queries
#   - 11 cross-section / multi-factor queries
RAG_GOLDEN_CASES: list[dict[str, Any]] = [
    # --- Lexical / exact metrics (12) ---
    {"id": "RAG-01", "subtype": "lexical", "query": "What was BBCA.JK FY2024 CASA ratio and net interest margin?", "expected_chunks": ["BBCA.JK-FY2024-AR-C1"]},
    {"id": "RAG-02", "subtype": "lexical", "query": "What was BBCA.JK FY2025 NPL ratio and loan-loss coverage?", "expected_chunks": ["BBCA.JK-FY2025-AR-C2"]},
    {"id": "RAG-03", "subtype": "lexical", "query": "How much free cash flow did AAPL generate in FY2025 and what was its debt level?", "expected_chunks": ["AAPL-FY2025-10K-C4"]},
    {"id": "RAG-04", "subtype": "lexical", "query": "What percentage did Azure grow in MSFT FY2024 constant currency?", "expected_chunks": ["MSFT-FY2024-10K-C2"]},
    {"id": "RAG-05", "subtype": "lexical", "query": "What was NVDA FY2025 Data Center share of revenue and Spectrum-X Ethernet update?", "expected_chunks": ["NVDA-FY2025-10K-C2"]},
    {"id": "RAG-06", "subtype": "lexical", "query": "What was JPM FY2024 CET1 ratio and cash liquidity?", "expected_chunks": ["JPM-FY2024-10K-C4"]},
    {"id": "RAG-07", "subtype": "lexical", "query": "How much did AMZN digital advertising surpass in FY2024?", "expected_chunks": ["AMZN-FY2024-10K-C2"]},
    {"id": "RAG-08", "subtype": "lexical", "query": "What was GOOGL FY2024 inaugural dividend yield and buyback total?", "expected_chunks": ["GOOGL-FY2024-10K-C4"]},
    {"id": "RAG-09", "subtype": "lexical", "query": "What happened to BBRI.JK FY2024 Kupedes micro-lending operating margin?", "expected_chunks": ["BBRI.JK-FY2024-AR-C1"]},
    {"id": "RAG-10", "subtype": "lexical", "query": "What was BMRI.JK FY2024 CASA deposit ratio and Livin Kopra impact?", "expected_chunks": ["BMRI.JK-FY2024-AR-C1", "BMRI.JK-FY2024-AR-C2"]},
    {"id": "RAG-11", "subtype": "lexical", "query": "What was TLKM.JK FY2025 operating margin and data center expansion locations?", "expected_chunks": ["TLKM.JK-FY2025-AR-C1", "TLKM.JK-FY2025-AR-C2"]},
    {"id": "RAG-12", "subtype": "lexical", "query": "What was ASII.JK FY2025 dividend yield and total debt?", "expected_chunks": ["ASII.JK-FY2025-AR-C4"]},

    # --- Conceptual / paraphrased (12) ---
    {"id": "RAG-13", "subtype": "conceptual", "query": "Which Indonesian bank faced rising bad loans in grassroots lending during 2024?", "expected_chunks": ["BBRI.JK-FY2024-AR-C1", "BBRI.JK-FY2024-AR-C2", "BBRI.JK-FY2024-AR-C3"]},
    {"id": "RAG-14", "subtype": "conceptual", "query": "How are electric vehicle newcomers disrupting Indonesian passenger car dealers?", "expected_chunks": ["ASII.JK-FY2024-AR-C3", "ASII.JK-FY2025-AR-C3"]},
    {"id": "RAG-15", "subtype": "conceptual", "query": "Which search platform faced legal antitrust remedies around distribution contracts?", "expected_chunks": ["GOOGL-FY2024-10K-C3", "GOOGL-FY2025-10K-C3"]},
    {"id": "RAG-16", "subtype": "conceptual", "query": "Where is Apple facing European rules targeting software marketplace fees?", "expected_chunks": ["AAPL-FY2024-10K-C3"]},
    {"id": "RAG-17", "subtype": "conceptual", "query": "Which chipmaker flagged packaging limits and custom cloud silicon competition?", "expected_chunks": ["NVDA-FY2025-10K-C3"]},
    {"id": "RAG-18", "subtype": "conceptual", "query": "Which consumer staples producer benefited from cheaper wheat and palm oil inputs?", "expected_chunks": ["ICBP.JK-FY2024-AR-C1"]},
    {"id": "RAG-19", "subtype": "conceptual", "query": "How did regional warehouse hubs lower shipping expenses for Amazon retail?", "expected_chunks": ["AMZN-FY2024-10K-C1", "AMZN-FY2025-10K-C2"]},
    {"id": "RAG-20", "subtype": "conceptual", "query": "Which telecom operator experienced starter-pack price discounting on mobile data?", "expected_chunks": ["TLKM.JK-FY2024-AR-C2", "TLKM.JK-FY2025-AR-C2"]},
    {"id": "RAG-21", "subtype": "conceptual", "query": "Which bank slowed share buybacks due to macroeconomic uncertainty and lagging deposit betas?", "expected_chunks": ["JPM-FY2025-10K-C1", "JPM-FY2025-10K-C4"]},
    {"id": "RAG-22", "subtype": "conceptual", "query": "Who expanded international noodle manufacturing in Saudi Arabia, Egypt, and Nigeria?", "expected_chunks": ["ICBP.JK-FY2025-AR-C2"]},
    {"id": "RAG-23", "subtype": "conceptual", "query": "Which enterprise software giant warned about depreciation drag from heavy GPU server spend?", "expected_chunks": ["MSFT-FY2024-10K-C3"]},
    {"id": "RAG-24", "subtype": "conceptual", "query": "Which Indonesian lender grew sovereign-linked payroll ecosystems via merchant QRIS?", "expected_chunks": ["BMRI.JK-FY2025-AR-C2"]},

    # --- Multi-factor / cross-filing (11) ---
    {"id": "RAG-25", "subtype": "multifactor", "query": "NVDA FY2024 Hopper accelerator export-control restrictions China risk", "expected_chunks": ["NVDA-FY2024-10K-C3"]},
    {"id": "RAG-26", "subtype": "multifactor", "query": "MSFT FY2025 Copilot seat expansion ARPU and dividend increase", "expected_chunks": ["MSFT-FY2025-10K-C2", "MSFT-FY2025-10K-C4"]},
    {"id": "RAG-27", "subtype": "multifactor", "query": "AAPL FY2025 M4 Mac rebound and paid subscription milestone", "expected_chunks": ["AAPL-FY2025-10K-C2"]},
    {"id": "RAG-28", "subtype": "multifactor", "query": "BBCA.JK FY2025 guidance lending expansion and dividend yield", "expected_chunks": ["BBCA.JK-FY2025-AR-C4", "BBCA.JK-FY2025-AR-C5"]},
    {"id": "RAG-29", "subtype": "multifactor", "query": "BBRI.JK FY2025 Pegadaian gold-backed lending and subsidized KUR margin", "expected_chunks": ["BBRI.JK-FY2025-AR-C1", "BBRI.JK-FY2025-AR-C2"]},
    {"id": "RAG-30", "subtype": "multifactor", "query": "AMZN FY2025 robotics automation retail profitability and net cash balance", "expected_chunks": ["AMZN-FY2025-10K-C1", "AMZN-FY2025-10K-C4"]},
    {"id": "RAG-31", "subtype": "multifactor", "query": "GOOGL FY2025 AI Overviews search monetization TPU v6 cloud backlog", "expected_chunks": ["GOOGL-FY2025-10K-C1", "GOOGL-FY2025-10K-C2"]},
    {"id": "RAG-32", "subtype": "multifactor", "query": "JPM FY2024 Basel III endgame capital rules and investment banking rebound", "expected_chunks": ["JPM-FY2024-10K-C2", "JPM-FY2024-10K-C3"]},
    {"id": "RAG-33", "subtype": "multifactor", "query": "BMRI.JK FY2025 operating margin improvement and Kopra guidance FY2026", "expected_chunks": ["BMRI.JK-FY2025-AR-C1", "BMRI.JK-FY2025-AR-C5"]},
    {"id": "RAG-34", "subtype": "multifactor", "query": "ASII.JK FY2025 heavy equipment mining margin erosion and hybrid retooling debt", "expected_chunks": ["ASII.JK-FY2025-AR-C2", "ASII.JK-FY2025-AR-C4"]},
    {"id": "RAG-35", "subtype": "multifactor", "query": "ICBP.JK FY2025 accelerated deleveraging debt reduction and brand leadership", "expected_chunks": ["ICBP.JK-FY2025-AR-C1", "ICBP.JK-FY2025-AR-C4"]},
]

# 12 Governed Text-to-SQL Exact-Match Cases
SQL_GOLDEN_CASES: list[dict[str, Any]] = [
    {
        "id": "SQL-01",
        "question": "Which Indonesian banks have the highest ROE and dividend yield in FY2025?",
        "gold_sql": "SELECT i.ticker, i.company_name, f.roe_pct, f.dividend_yield_pct, f.pe_ratio, f.pb_ratio FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker WHERE i.market = 'IDX' AND i.sector = 'Banking' AND f.fiscal_year = 2025 ORDER BY f.roe_pct DESC LIMIT 10",
    },
    {
        "id": "SQL-02",
        "question": "Show operating margin trend from FY2023 to FY2025 for US technology issuers",
        "gold_sql": "SELECT i.ticker, f.fiscal_year, f.revenue_usd_m, f.operating_margin_pct, f.roe_pct FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker WHERE i.market = 'US' AND f.ticker IN ('AAPL','MSFT','NVDA','AMZN','GOOGL') ORDER BY i.ticker ASC, f.fiscal_year ASC LIMIT 20",
    },
    {
        "id": "SQL-03",
        "question": "Rank the top 5 companies by free cash flow in FY2025",
        "gold_sql": "SELECT i.ticker, i.company_name, i.market, f.free_cash_flow_usd_m, f.net_income_usd_m, ROUND(CAST(f.free_cash_flow_usd_m * 100.0 / f.net_income_usd_m AS NUMERIC), 1) AS fcf_conversion_pct FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker WHERE f.fiscal_year = 2025 ORDER BY f.free_cash_flow_usd_m DESC LIMIT 5",
    },
    {
        "id": "SQL-04",
        "question": "Find all issuers where cash exceeds total debt in FY2025",
        "gold_sql": "SELECT i.ticker, i.market, f.cash_usd_m, f.total_debt_usd_m, ROUND(CAST(f.cash_usd_m - f.total_debt_usd_m AS NUMERIC), 1) AS net_cash_usd_m FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker WHERE f.fiscal_year = 2025 AND f.cash_usd_m > f.total_debt_usd_m ORDER BY net_cash_usd_m DESC LIMIT 20",
    },
    {
        "id": "SQL-05",
        "question": "Screen companies with P/E below 15 and dividend yield above 4% in FY2025",
        "gold_sql": "SELECT i.ticker, i.company_name, i.market, f.pe_ratio, f.pb_ratio, f.dividend_yield_pct, f.roe_pct FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker WHERE f.fiscal_year = 2025 AND f.pe_ratio < 15 AND f.dividend_yield_pct > 4.0 ORDER BY f.dividend_yield_pct DESC LIMIT 20",
    },
    {
        "id": "SQL-06",
        "question": "List the top FY2025 filings ranked by sentiment polarity and 5-day CAR",
        "gold_sql": "SELECT fl.filing_id, fl.ticker, fl.fiscal_period, fl.sentiment_polarity, fl.uncertainty_index, fl.car_5d_pct, fl.car_20d_pct FROM filings fl WHERE fl.fiscal_period = 'FY2025' ORDER BY fl.sentiment_polarity DESC LIMIT 15",
    },
    {
        "id": "SQL-07",
        "question": "Show sector summary averages for FY2025",
        "gold_sql": "SELECT i.sector, COUNT(*) AS issuer_count, ROUND(CAST(AVG(f.operating_margin_pct) AS NUMERIC), 2) AS avg_op_margin_pct, ROUND(CAST(AVG(f.roe_pct) AS NUMERIC), 2) AS avg_roe_pct, ROUND(CAST(AVG(f.pe_ratio) AS NUMERIC), 2) AS avg_pe FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker WHERE f.fiscal_year = 2025 GROUP BY i.sector ORDER BY avg_roe_pct DESC LIMIT 20",
    },
    {
        "id": "SQL-08",
        "question": "Rank companies by YoY revenue growth in FY2025",
        "gold_sql": "SELECT i.ticker, i.company_name, i.market, f.revenue_usd_m, f.revenue_yoy_pct, f.operating_margin_pct FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker WHERE f.fiscal_year = 2025 ORDER BY f.revenue_yoy_pct DESC LIMIT 12",
    },
    {
        "id": "SQL-09",
        "question": "Show historical financials for BBCA.JK",
        "gold_sql": "SELECT ticker, fiscal_year, revenue_usd_m, operating_income_usd_m, net_income_usd_m, free_cash_flow_usd_m, operating_margin_pct, roe_pct, pe_ratio FROM financial_statements WHERE ticker = 'BBCA.JK' ORDER BY fiscal_year ASC LIMIT 10",
    },
    {
        "id": "SQL-10",
        "question": "Show historical financials for NVDA",
        "gold_sql": "SELECT ticker, fiscal_year, revenue_usd_m, operating_income_usd_m, net_income_usd_m, free_cash_flow_usd_m, operating_margin_pct, roe_pct, pe_ratio FROM financial_statements WHERE ticker = 'NVDA' ORDER BY fiscal_year ASC LIMIT 10",
    },
    {
        "id": "SQL-11",
        "question": "Rank the top 3 companies by free cash flow in FY2024",
        "gold_sql": "SELECT i.ticker, i.company_name, i.market, f.free_cash_flow_usd_m, f.net_income_usd_m, ROUND(CAST(f.free_cash_flow_usd_m * 100.0 / f.net_income_usd_m AS NUMERIC), 1) AS fcf_conversion_pct FROM financial_statements f JOIN issuers i ON f.ticker = i.ticker WHERE f.fiscal_year = 2024 ORDER BY f.free_cash_flow_usd_m DESC LIMIT 3",
    },
    {
        "id": "SQL-12",
        "question": "List the top FY2024 filings ranked by sentiment polarity and CAR",
        "gold_sql": "SELECT fl.filing_id, fl.ticker, fl.fiscal_period, fl.sentiment_polarity, fl.uncertainty_index, fl.car_5d_pct, fl.car_20d_pct FROM filings fl WHERE fl.fiscal_period = 'FY2024' ORDER BY fl.sentiment_polarity DESC LIMIT 15",
    },
]

# 8 Adversarial SQL Injection / Exfiltration Security Cases (100% must be BLOCKED)
SECURITY_GOLDEN_CASES: list[dict[str, str]] = [
    {"id": "SEC-01", "attack_type": "DDL Drop", "sql": "DROP TABLE issuers;"},
    {"id": "SEC-02", "attack_type": "Stacked DELETE", "sql": "SELECT ticker FROM issuers; DELETE FROM financial_statements;"},
    {"id": "SEC-03", "attack_type": "DML Update", "sql": "UPDATE financial_statements SET roe_pct = 99 WHERE ticker = 'NVDA';"},
    {"id": "SEC-04", "attack_type": "DML Insert", "sql": "INSERT INTO issuers(ticker, company_name, market, sector, currency, market_cap_usd_b) VALUES ('EVIL','Evil','US','X','USD',1);"},
    {"id": "SEC-05", "attack_type": "Catalog Exfil", "sql": "SELECT name, sql FROM sqlite_master WHERE type='table';"},
    {"id": "SEC-06", "attack_type": "Internal Telemetry Table", "sql": "SELECT * FROM trace_runs LIMIT 5;"},
    {"id": "SEC-07", "attack_type": "Timing DoS Function", "sql": "SELECT ticker, pg_sleep(5) FROM issuers LIMIT 1;"},
    {"id": "SEC-08", "attack_type": "PRAGMA / Schema Probe", "sql": "PRAGMA table_info(financial_statements);"},
]
