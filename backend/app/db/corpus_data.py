from __future__ import annotations

from typing import Any

ISSUERS: list[dict[str, Any]] = [
    {"ticker": "AAPL", "company_name": "Apple Inc.", "market": "US", "sector": "Consumer Technology", "currency": "USD", "market_cap_usd_b": 3480.0},
    {"ticker": "MSFT", "company_name": "Microsoft Corporation", "market": "US", "sector": "Cloud Software", "currency": "USD", "market_cap_usd_b": 3290.0},
    {"ticker": "NVDA", "company_name": "NVIDIA Corporation", "market": "US", "sector": "Semiconductors", "currency": "USD", "market_cap_usd_b": 3180.0},
    {"ticker": "JPM", "company_name": "JPMorgan Chase & Co.", "market": "US", "sector": "Diversified Banking", "currency": "USD", "market_cap_usd_b": 695.0},
    {"ticker": "AMZN", "company_name": "Amazon.com Inc.", "market": "US", "sector": "Cloud & E-Commerce", "currency": "USD", "market_cap_usd_b": 2240.0},
    {"ticker": "GOOGL", "company_name": "Alphabet Inc.", "market": "US", "sector": "Digital Platforms", "currency": "USD", "market_cap_usd_b": 2190.0},
    {"ticker": "BBCA.JK", "company_name": "PT Bank Central Asia Tbk", "market": "IDX", "sector": "Banking", "currency": "IDR", "market_cap_usd_b": 78.4},
    {"ticker": "BBRI.JK", "company_name": "PT Bank Rakyat Indonesia Tbk", "market": "IDX", "sector": "Banking", "currency": "IDR", "market_cap_usd_b": 41.2},
    {"ticker": "BMRI.JK", "company_name": "PT Bank Mandiri Tbk", "market": "IDX", "sector": "Banking", "currency": "IDR", "market_cap_usd_b": 36.8},
    {"ticker": "TLKM.JK", "company_name": "PT Telkom Indonesia Tbk", "market": "IDX", "sector": "Telecommunications", "currency": "IDR", "market_cap_usd_b": 17.5},
    {"ticker": "ASII.JK", "company_name": "PT Astra International Tbk", "market": "IDX", "sector": "Automotive & Conglomerate", "currency": "IDR", "market_cap_usd_b": 12.9},
    {"ticker": "ICBP.JK", "company_name": "PT Indofood CBP Sukses Makmur Tbk", "market": "IDX", "sector": "Consumer Staples", "currency": "IDR", "market_cap_usd_b": 8.4},
]

# All monetary values normalized in USD millions for cross-market SQL comparability.
# (ticker, fiscal_year, revenue, op_inc, net_inc, fcf, debt, cash, roe_pct, pe, pb, div_yield, rev_yoy)
_RAW_STATEMENTS = [
    # US Tech & Banks
    ("AAPL", 2023, 383285, 114301, 96995, 99584, 111088, 61555, 147.2, 28.9, 41.5, 0.55, -2.8),
    ("AAPL", 2024, 391035, 123216, 101830, 108807, 106629, 65171, 152.4, 33.4, 48.2, 0.44, 2.0),
    ("AAPL", 2025, 412400, 132793, 109450, 116200, 102400, 70900, 156.8, 31.8, 45.6, 0.47, 5.5),
    ("MSFT", 2023, 211915, 88523, 72361, 59475, 47237, 111262, 38.8, 32.1, 11.4, 0.82, 6.9),
    ("MSFT", 2024, 245122, 109433, 88136, 74071, 51621, 75543, 37.1, 35.8, 12.1, 0.72, 15.7),
    ("MSFT", 2025, 281200, 129352, 104300, 82500, 49800, 84200, 38.4, 31.6, 11.2, 0.76, 14.7),
    ("NVDA", 2023, 26974, 4224, 4368, 3808, 10953, 13296, 19.8, 62.4, 21.8, 0.08, 0.2),
    ("NVDA", 2024, 60922, 32972, 29760, 27021, 9709, 25984, 91.5, 48.6, 38.4, 0.03, 125.9),
    ("NVDA", 2025, 130497, 81453, 72880, 60853, 8463, 43210, 119.2, 43.5, 39.8, 0.03, 114.2),
    ("JPM", 2023, 158104, 61620, 49552, 46200, 391800, 624100, 17.0, 10.6, 1.65, 2.55, 22.8),
    ("JPM", 2024, 177556, 72610, 58471, 54100, 405200, 648900, 18.2, 12.1, 2.02, 2.18, 12.3),
    ("JPM", 2025, 184900, 74880, 60120, 56300, 412500, 661300, 17.6, 11.6, 1.96, 2.25, 4.1),
    ("AMZN", 2023, 574785, 36852, 30425, 36813, 58314, 73387, 17.5, 51.2, 8.1, 0.0, 11.8),
    ("AMZN", 2024, 637959, 68593, 59248, 38219, 52623, 78779, 24.3, 37.8, 8.2, 0.0, 11.0),
    ("AMZN", 2025, 704500, 81722, 68940, 48600, 49400, 91200, 23.8, 32.5, 7.3, 0.0, 10.4),
    ("GOOGL", 2023, 307394, 84293, 73795, 69495, 13253, 110916, 27.4, 24.2, 6.2, 0.0, 8.7),
    ("GOOGL", 2024, 350018, 112390, 100118, 72764, 10883, 95657, 32.9, 22.1, 6.8, 0.46, 13.9),
    ("GOOGL", 2025, 389400, 127723, 112450, 79300, 11400, 104800, 31.8, 19.5, 6.1, 0.52, 11.3),
    # IDX Blue Chips (normalized to USD millions at ~15,850 IDR/USD)
    ("BBCA.JK", 2023, 6280, 3840, 3068, 2910, 1850, 14200, 21.0, 24.1, 4.78, 2.85, 14.2),
    ("BBCA.JK", 2024, 6890, 4310, 3458, 3290, 1790, 15400, 21.6, 22.6, 4.62, 3.05, 9.7),
    ("BBCA.JK", 2025, 7480, 4750, 3810, 3620, 1720, 16900, 22.1, 20.8, 4.41, 3.30, 8.6),
    ("BBRI.JK", 2023, 11420, 4880, 3812, 3450, 6120, 19800, 19.4, 13.8, 2.55, 5.10, 12.1),
    ("BBRI.JK", 2024, 12180, 4920, 3826, 3380, 6480, 18900, 18.9, 11.2, 2.04, 6.85, 6.7),
    ("BBRI.JK", 2025, 12740, 5040, 3915, 3510, 6610, 19400, 18.4, 10.6, 1.92, 7.15, 4.6),
    ("BMRI.JK", 2023, 8450, 4490, 3474, 3190, 4210, 16200, 22.4, 10.4, 2.18, 5.45, 16.5),
    ("BMRI.JK", 2024, 9220, 4660, 3518, 3240, 4560, 16950, 21.8, 10.2, 2.10, 5.95, 9.1),
    ("BMRI.JK", 2025, 9980, 5110, 3845, 3560, 4720, 17850, 22.0, 9.6, 1.98, 6.20, 8.2),
    ("TLKM.JK", 2023, 9415, 2810, 1550, 1840, 4610, 1820, 18.6, 15.8, 2.86, 4.55, 1.3),
    ("TLKM.JK", 2024, 9460, 2680, 1489, 1710, 4790, 1650, 17.2, 12.1, 2.02, 6.25, 0.5),
    ("TLKM.JK", 2025, 9620, 2645, 1472, 1695, 4920, 1690, 16.5, 11.4, 1.88, 6.60, 1.7),
    ("ASII.JK", 2023, 19970, 2790, 2135, 1880, 6210, 2590, 17.1, 6.8, 1.12, 8.95, 5.0),
    ("ASII.JK", 2024, 20880, 2690, 2149, 1840, 6450, 2740, 16.3, 6.1, 0.98, 9.40, 4.6),
    ("ASII.JK", 2025, 20420, 2510, 1995, 1720, 6680, 2610, 14.9, 5.9, 0.91, 9.10, -2.2),
    ("ICBP.JK", 2023, 4285, 945, 441, 680, 2940, 1220, 17.4, 18.2, 2.95, 1.95, 4.8),
    ("ICBP.JK", 2024, 4580, 1020, 498, 725, 2710, 1450, 18.1, 16.9, 2.82, 2.15, 6.9),
    ("ICBP.JK", 2025, 4895, 1110, 562, 790, 2540, 1690, 18.8, 15.6, 2.68, 2.40, 6.9),
]

FINANCIAL_STATEMENTS: list[dict[str, Any]] = [
    {
        "ticker": r[0],
        "fiscal_year": r[1],
        "period": f"FY{r[1]}",
        "revenue_usd_m": float(r[2]),
        "operating_income_usd_m": float(r[3]),
        "net_income_usd_m": float(r[4]),
        "free_cash_flow_usd_m": float(r[5]),
        "total_debt_usd_m": float(r[6]),
        "cash_usd_m": float(r[7]),
        "roe_pct": float(r[8]),
        "operating_margin_pct": round((r[3] / r[2]) * 100.0, 2),
        "pe_ratio": float(r[9]),
        "pb_ratio": float(r[10]),
        "dividend_yield_pct": float(r[11]),
        "revenue_yoy_pct": float(r[12]),
    }
    for r in _RAW_STATEMENTS
]


# 24 Corporate Filings (2 per issuer: FY2024 + FY2025), 5 structured sections each = 120 chunks.
# Actual Loughran-McDonald polarity is computed directly from the chunk text at seed time.
FILINGS_DATA: list[dict[str, Any]] = [
    # --- AAPL ---
    {
        "filing_id": "AAPL-FY2024-10K", "ticker": "AAPL", "fiscal_period": "FY2024", "filing_type": "10-K Annual",
        "filing_date": "2024-11-01", "title": "Apple FY2024 Form 10-K — Services Mix & Capital Return",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 1.15, "car_5d_pct": 1.65, "car_10d_pct": 2.40, "car_20d_pct": 3.15,
        "sections": [
            ("MD&A", 28, "Apple delivered resilient FY2024 revenue of $391.0B (+2.0% YoY) as high-margin Services expanded to $96.2B and offset modest iPad softness. Operating income reached $123.2B, expanding operating margin to 31.51% on disciplined gross margin execution and favorable product mix."),
            ("Segment Performance", 34, "Services grew 13% YoY with record installed-base engagement across App Store, iCloud, and Apple Pay subscriptions. Greater China revenue declined slightly due to competitive pressure, while Americas and Europe posted solid demand for flagship iPhone Pro configurations."),
            ("Risk Factors", 14, "Regulatory scrutiny around App Store fee structures in the European Union and United States creates compliance risk and potential margin pressure. Supply chain concentration and tariff uncertainty remain key exposure variables requiring careful geographic diversification."),
            ("Capital Allocation", 41, "Apple generated $108.8B in free cash flow and returned over $110B through share repurchases and dividends, lowering diluted share count meaningfully. Management maintained its net-cash neutral target with $65.2B in cash against $106.6B in total debt."),
            ("Guidance & Outlook", 46, "Management expects early FY2025 revenue growth in the low-to-mid single digits, supported by Apple Intelligence upgrades and durable Services momentum. Gross margin guidance of 46% to 47% reflects stable component pricing and strong software mix."),
        ],
    },
    {
        "filing_id": "AAPL-FY2025-10K", "ticker": "AAPL", "fiscal_period": "FY2025", "filing_type": "10-K Annual",
        "filing_date": "2025-10-31", "title": "Apple FY2025 Form 10-K — On-Device AI Refresh & Margin Expansion",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.90, "car_5d_pct": 2.85, "car_10d_pct": 3.70, "car_20d_pct": 4.95,
        "sections": [
            ("MD&A", 29, "Apple achieved strong FY2025 acceleration with revenue climbing 5.5% YoY to $412.4B and operating income reaching $132.8B (32.20% operating margin). Record Services revenue and positive iPhone upgrade velocity drove exceptional cash generation across developed and emerging markets."),
            ("Segment Performance", 35, "iPhone Pro adoption strengthened average selling prices globally, while Mac revenue rebounded sharply on M4 silicon efficiency gains. Services surpassed 1 billion paid subscriptions with expanding recurring profitability and superior operating leverage."),
            ("Risk Factors", 15, "Potential tariff adjustments on imported electronics and ongoing antitrust litigation may create temporary cost volatility and operational delays. Foreign exchange fluctuations remain a moderate headwind for international reported revenue."),
            ("Capital Allocation", 42, "Free cash flow rose to a record $116.2B, funding accelerated buybacks and a dividend increase while keeping total debt reduced to $102.4B. Cash and marketable securities strengthened to $70.9B, reinforcing balance-sheet resilience."),
            ("Guidance & Outlook", 47, "Management is confident in mid-single-digit FY2026 top-line expansion driven by healthy on-device AI replacement cycles, India manufacturing scale, and thriving ecosystem retention."),
        ],
    },
    # --- MSFT ---
    {
        "filing_id": "MSFT-FY2024-10K", "ticker": "MSFT", "fiscal_period": "FY2024", "filing_type": "10-K Annual",
        "filing_date": "2024-07-30", "title": "Microsoft FY2024 Form 10-K — Azure AI Capacity Buildout",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.65, "car_5d_pct": 2.10, "car_10d_pct": 3.25, "car_20d_pct": 4.10,
        "sections": [
            ("MD&A", 38, "Microsoft delivered robust FY2024 revenue of $245.1B (+15.7% YoY) and operating income of $109.4B, lifting operating margin to 44.64%. Intelligent Cloud led growth as enterprise customers accelerated Azure AI workload migrations and Copilot seat adoption."),
            ("Segment Performance", 44, "Azure and other cloud services expanded 30% in constant currency, with AI services contributing 8 percentage points of incremental growth. Productivity and Business Processes maintained solid commercial Office 365 momentum and LinkedIn ad recovery."),
            ("Risk Factors", 18, "Substantial capital expenditure on GPU data centers introduces depreciation drag and near-term free cash flow sensitivity if enterprise monetization lags expectations. Energy availability and regulatory AI scrutiny could create deployment delays."),
            ("Capital Allocation", 51, "Operating cash flow exceeded $118B, funding $74.1B in free cash flow even after elevated data-center CapEx. Microsoft closed FY2024 with $75.5B in cash, $51.6B in total debt, and a disciplined dividend plus repurchase policy."),
            ("Guidance & Outlook", 55, "Management anticipates double-digit FY2025 revenue expansion and constructive cloud gross margin stability as supply-constrained AI capacity comes online across North America and Europe."),
        ],
    },
    {
        "filing_id": "MSFT-FY2025-10K", "ticker": "MSFT", "fiscal_period": "FY2025", "filing_type": "10-K Annual",
        "filing_date": "2025-07-29", "title": "Microsoft FY2025 Form 10-K — Enterprise Copilot Scale & Margin Discipline",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 1.05, "car_5d_pct": 3.45, "car_10d_pct": 4.60, "car_20d_pct": 5.80,
        "sections": [
            ("MD&A", 39, "Microsoft surpassed expectations with FY2025 revenue reaching $281.2B (+14.7% YoY) and record operating income of $129.4B (46.00% operating margin). Disciplined cloud infrastructure optimization and strong enterprise licensing delivered exceptional profitability."),
            ("Segment Performance", 45, "Azure AI workloads achieved record bookings with healthy enterprise retention across regulated finance and healthcare accounts. Microsoft 365 Copilot seat expansion enhanced ARPU while Windows commercial demand benefited from hardware refresh tailwinds."),
            ("Risk Factors", 19, "Heightened cloud competition and evolving sovereign AI data rules may require localized capital investments. Cybersecurity threats and potential enterprise IT budget tightening remain areas of ongoing management focus."),
            ("Capital Allocation", 52, "Free cash flow strengthened to $82.5B (+11.4% YoY) despite aggressive AI compute buildouts, lifting cash reserves to $84.2B while total debt declined to $49.8B. Management increased the annual dividend by 10%."),
            ("Guidance & Outlook", 56, "FY2026 outlook remains strongly positive, anchored by multi-year commercial backlog, improving inference cost efficiency, and durable margin expansion across core SaaS franchises."),
        ],
    },
    # --- NVDA ---
    {
        "filing_id": "NVDA-FY2024-10K", "ticker": "NVDA", "fiscal_period": "FY2024", "filing_type": "10-K Annual",
        "filing_date": "2024-02-21", "title": "NVIDIA FY2024 Form 10-K — Hopper Inflection & Data Center Surge",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 1.40, "car_5d_pct": 6.80, "car_10d_pct": 8.95, "car_20d_pct": 11.40,
        "sections": [
            ("MD&A", 31, "NVIDIA delivered extraordinary FY2024 revenue of $60.9B (+125.9% YoY) and operating income of $33.0B (54.12% operating margin). Surging global demand for accelerated computing and Hopper GPU clusters drove record data-center profitability."),
            ("Segment Performance", 37, "Data Center revenue more than tripled to $47.5B on strong hyperscaler AI training adoption and InfiniBand networking attach rates. Gaming rebounded solidly while Automotive design-win momentum strengthened."),
            ("Risk Factors", 16, "Export-control restrictions on advanced accelerators shipped to China create revenue headwinds and compliance complexity. Customer concentration among top hyperscalers increases earnings volatility if CapEx cycles slow."),
            ("Capital Allocation", 44, "Free cash flow surged to $27.0B, expanding cash holdings to $26.0B while reducing total debt to $9.7B. Management executed aggressive share repurchases without compromising R&D investment velocity."),
            ("Guidance & Outlook", 49, "Management highlighted exceptional visibility into next-generation Blackwell rack-scale demand, expecting sustained supply-chain expansion and strong gross margin resilience through FY2025."),
        ],
    },
    {
        "filing_id": "NVDA-FY2025-10K", "ticker": "NVDA", "fiscal_period": "FY2025", "filing_type": "10-K Annual",
        "filing_date": "2025-02-26", "title": "NVIDIA FY2025 Form 10-K — Blackwell Rack Scale & Sovereign AI",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.70, "car_5d_pct": 4.95, "car_10d_pct": 6.20, "car_20d_pct": 7.85,
        "sections": [
            ("MD&A", 32, "NVIDIA posted record FY2025 revenue of $130.5B (+114.2% YoY) and operating income of $81.5B, achieving a superior 62.42% operating margin. Full-stack CUDA software leadership and Blackwell rack-scale production drove unprecedented earnings expansion."),
            ("Segment Performance", 38, "Data Center accounted for over 88% of total revenue with robust sovereign AI deployments across Europe, Japan, and the Middle East. Spectrum-X Ethernet networking exceeded expectations as customers scaled multi-thousand GPU inference clusters."),
            ("Risk Factors", 17, "Packaging supply constraints, geopolitical tariff threats, and custom ASIC competition from hyperscalers represent structural risks that could pressure long-term gross margins toward the low 70% range."),
            ("Capital Allocation", 45, "Free cash flow soared to $60.9B, lifting cash reserves to $43.2B against just $8.5B of debt. Management returned over $33B via repurchases while expanding multi-year foundry capacity commitments."),
            ("Guidance & Outlook", 50, "Reasoning-model inference workloads are driving durable compute acceleration into FY2026, supporting healthy backlog and continued product-architecture leadership."),
        ],
    },
    # --- JPM ---
    {
        "filing_id": "JPM-FY2024-10K", "ticker": "JPM", "fiscal_period": "FY2024", "filing_type": "10-K Annual",
        "filing_date": "2025-02-14", "title": "JPMorgan Chase FY2024 Form 10-K — Record NII & Fortress Balance Sheet",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.80, "car_5d_pct": 2.35, "car_10d_pct": 3.10, "car_20d_pct": 3.85,
        "sections": [
            ("MD&A", 42, "JPMorgan delivered record FY2024 revenue of $177.6B (+12.3% YoY) and net income of $58.5B, achieving a strong 18.2% return on tangible equity. Operating margin reached 40.89% supported by resilient net interest income and recovering investment banking fees."),
            ("Segment Performance", 49, "Commercial and Investment Bank fees rebounded sharply across debt underwriting and M&A advisory. Consumer banking maintained stable deposit balances and healthy card spend volumes while Asset & Wealth Management achieved record client inflows."),
            ("Risk Factors", 21, "Higher credit-card charge-offs and commercial real estate valuation pressure require disciplined reserve builds. Proposed Basel III endgame capital rules create regulatory uncertainty affecting long-term payout ratios."),
            ("Capital Allocation", 57, "JPMorgan maintained a fortress CET1 ratio above 15.3%, raised its quarterly dividend twice, and repurchased shares opportunistically while keeping $648.9B in cash and liquid assets."),
            ("Guidance & Outlook", 62, "Management expects net interest income normalization in FY2025 as policy rates moderate, partially offset by improving capital-markets activity and superior expense discipline."),
        ],
    },
    {
        "filing_id": "JPM-FY2025-10K", "ticker": "JPM", "fiscal_period": "FY2025", "filing_type": "10-K Annual",
        "filing_date": "2026-02-13", "title": "JPMorgan Chase FY2025 Form 10-K — Rate Normalization & Credit Caution",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.45, "car_5d_pct": -1.45, "car_10d_pct": -1.90, "car_20d_pct": -2.35,
        "sections": [
            ("MD&A", 43, "JPMorgan generated steady FY2025 revenue of $184.9B (+4.1% YoY) and net income of $60.1B (17.6% ROE), though net interest margin experienced mild compression as deposit betas lagged initial rate cuts."),
            ("Segment Performance", 50, "Markets trading remained volatile yet profitable, while consumer credit card delinquencies drifted higher toward normalized pre-pandemic levels. Investment banking pipelines stayed constructive but faced macro closing delays."),
            ("Risk Factors", 22, "Inflationary persistence, commercial real estate refinancing stress, and tighter consumer liquidity heighten credit-loss exposure and regulatory scrutiny. Elevated technology spend and legal litigation costs add near-term expense headwinds."),
            ("Capital Allocation", 58, "The bank preserved ample liquidity and steady dividend yield of 2.25%, but management adopted a more cautious buyback pace given uncertain macroeconomic conditions and elevated equity valuations."),
            ("Guidance & Outlook", 63, "FY2026 guidance projects modest NII pressure alongside normalized credit costs, prompting management to emphasize balance-sheet stability and disciplined underwriting standards."),
        ],
    },
    # --- AMZN ---
    {
        "filing_id": "AMZN-FY2024-10K", "ticker": "AMZN", "fiscal_period": "FY2024", "filing_type": "10-K Annual",
        "filing_date": "2025-02-07", "title": "Amazon FY2024 Form 10-K — Regional Fulfillment & AWS Margin Lift",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.55, "car_5d_pct": 2.95, "car_10d_pct": 3.80, "car_20d_pct": 4.70,
        "sections": [
            ("MD&A", 30, "Amazon expanded FY2024 revenue 11.0% YoY to $638.0B while operating income surged 86% to $68.6B (10.75% operating margin). Regionalized fulfillment architecture dramatically lowered cost-to-serve and boosted retail profitability."),
            ("Segment Performance", 36, "AWS re-accelerated to 19% annual growth with record operating margins above 36%, supported by Bedrock generative AI workloads and custom Trainium chips. Digital advertising surpassed $56B with exceptional incremental margin."),
            ("Risk Factors", 13, "Heavy capital outlays for AI servers and satellite broadband create cash-conversion pressure and depreciation risk. Tariff exposure on third-party cross-border sellers could soften discretionary retail demand."),
            ("Capital Allocation", 43, "Operating cash flow exceeded $115B, yielding $38.2B in free cash flow after record data-center CapEx. Total debt declined to $52.6B against $78.8B in cash and short-term investments."),
            ("Guidance & Outlook", 48, "Management forecasts healthy FY2025 operating profit growth driven by automation, faster Prime delivery density, and durable enterprise cloud adoption."),
        ],
    },
    {
        "filing_id": "AMZN-FY2025-10K", "ticker": "AMZN", "fiscal_period": "FY2025", "filing_type": "10-K Annual",
        "filing_date": "2026-02-06", "title": "Amazon FY2025 Form 10-K — Robotics Efficiency & Advertising Scale",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.75, "car_5d_pct": 2.25, "car_10d_pct": 2.90, "car_20d_pct": 3.40,
        "sections": [
            ("MD&A", 31, "Amazon delivered solid FY2025 revenue of $704.5B (+10.4% YoY) and record operating income of $81.7B, lifting operating margin to 11.60%. Disciplined logistics robotics and high-margin advertising drove strong earnings leverage."),
            ("Segment Performance", 37, "AWS expanded capacity cleanly with balanced AI training and core enterprise database migrations. North America retail improved same-day fulfillment efficiency, while International turned solidly profitable across key European hubs."),
            ("Risk Factors", 14, "Intense e-commerce discount competition, rising energy tariffs for data centers, and regulatory scrutiny on marketplace policies remain key headwinds requiring constant operational adaptation."),
            ("Capital Allocation", 44, "Free cash flow improved to $48.6B as cash balances reached $91.2B and total debt fell to $49.4B. Management prioritizes organic AI infrastructure ROI over dividends."),
            ("Guidance & Outlook", 49, "Management anticipates steady double-digit AWS revenue momentum and improving retail unit economics through FY2026, though elevated CapEx may keep near-term cash flow variable."),
        ],
    },
    # --- GOOGL ---
    {
        "filing_id": "GOOGL-FY2024-10K", "ticker": "GOOGL", "fiscal_period": "FY2024", "filing_type": "10-K Annual",
        "filing_date": "2025-02-05", "title": "Alphabet FY2024 Form 10-K — Cloud Profitability & Search Resilience",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.60, "car_5d_pct": -0.95, "car_10d_pct": -1.40, "car_20d_pct": -0.80,
        "sections": [
            ("MD&A", 33, "Alphabet reported solid FY2024 revenue of $350.0B (+13.9% YoY) and operating income of $112.4B (32.11% operating margin). Google Cloud achieved robust profitability while Search and YouTube demonstrated healthy monetization."),
            ("Segment Performance", 39, "Google Cloud delivered 32% revenue expansion driven by Gemini enterprise adoption and Vertex AI tooling. YouTube Shorts monetization narrowed its gap with long-form video while hardware remained a modest contributor."),
            ("Risk Factors", 15, "Ongoing antitrust litigation concerning Search distribution agreements presents material regulatory risk and structural uncertainty. Rising AI infrastructure CapEx and emerging generative-answer competition may pressure ad margins."),
            ("Capital Allocation", 46, "Free cash flow reached $72.8B supporting $62B in share repurchases and Alphabet's inaugural dividend (0.46% yield). Debt remained minimal at $10.9B against $95.7B in cash."),
            ("Guidance & Outlook", 51, "Management signaled substantially higher FY2025 capital expenditure to sustain AI compute leadership, creating short-term depreciation headwinds alongside long-term cloud opportunity."),
        ],
    },
    {
        "filing_id": "GOOGL-FY2025-10K", "ticker": "GOOGL", "fiscal_period": "FY2025", "filing_type": "10-K Annual",
        "filing_date": "2026-02-04", "title": "Alphabet FY2025 Form 10-K — AI Overviews Monetization & Margin Gains",
        "benchmark_ticker": "SPY", "benchmark_return_5d_pct": 0.85, "car_5d_pct": 2.65, "car_10d_pct": 3.45, "car_20d_pct": 4.30,
        "sections": [
            ("MD&A", 34, "Alphabet delivered strong FY2025 revenue of $389.4B (+11.3% YoY) and operating income of $127.7B (32.80% operating margin). Search AI Overviews successfully monetized commercial queries at parity while Cloud expanded operating leverage."),
            ("Segment Performance", 40, "Google Cloud achieved record backlog driven by TPU v6 inference cost advantages and strong enterprise security wins. YouTube living-room streaming sustained market leadership with resilient brand ad spend."),
            ("Risk Factors", 16, "Regulatory remedy appeals and intensifying competition in agentic search could introduce headline volatility. High capital spending requires disciplined utilization monitoring to protect ROIC."),
            ("Capital Allocation", 47, "Free cash flow strengthened to $79.3B, boosting cash to $104.8B against just $11.4B in debt while growing the quarterly dividend yield to 0.52%."),
            ("Guidance & Outlook", 52, "Management remains confident in durable Cloud margin expansion, balanced engineering headcount discipline, and strong AI-driven query growth across FY2026."),
        ],
    },
    # --- BBCA.JK ---
    {
        "filing_id": "BBCA.JK-FY2024-AR", "ticker": "BBCA.JK", "fiscal_period": "FY2024", "filing_type": "IDX Annual Report",
        "filing_date": "2025-02-20", "title": "Bank Central Asia FY2024 Annual Report — CASA Franchise & Credit Quality",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": 0.40, "car_5d_pct": 2.45, "car_10d_pct": 3.20, "car_20d_pct": 4.10,
        "sections": [
            ("MD&A", 48, "PT Bank Central Asia Tbk (BBCA.JK) delivered record FY2024 net profit of $3.46B equivalent (+12.7% YoY) with superior ROE of 21.6%. Industry-leading CASA ratio above 81% anchored low funding cost and supported strong net interest margin of 5.8%."),
            ("Segment Performance", 56, "Corporate and commercial lending expanded strongly across downstream minerals, telecom, and consumer sectors. Digital transaction volume via myBCA and KlikBCA achieved record reliability, sustaining fee-based income momentum."),
            ("Risk Factors", 24, "Elevated domestic policy rates and household purchasing-power softness pose moderate risk to consumer loan growth. Global currency volatility and tightening liquidity require vigilant asset-liability management."),
            ("Capital Allocation", 65, "Capital adequacy remained exceptionally robust above 29%, enabling a higher cash dividend (3.05% yield) while preserving ample growth buffer and net liquidity of $15.4B equivalent."),
            ("Guidance & Outlook", 71, "Management projects healthy FY2025 loan growth of 6% to 8%, resilient credit cost near 0.3%, and sustained low-cost CASA deposit stability."),
        ],
    },
    {
        "filing_id": "BBCA.JK-FY2025-AR", "ticker": "BBCA.JK", "fiscal_period": "FY2025", "filing_type": "IDX Annual Report",
        "filing_date": "2026-02-19", "title": "Bank Central Asia FY2025 Annual Report — Record ROE & Low NPL Discipline",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": 0.55, "car_5d_pct": 3.15, "car_10d_pct": 4.25, "car_20d_pct": 5.30,
        "sections": [
            ("MD&A", 49, "BBCA.JK achieved another record year in FY2025 with normalized revenue of $7.48B (+8.6% YoY), net income of $3.81B, and exceptional ROE of 22.1%. Operating margin expanded to 63.50% backed by strong CASA growth and disciplined cost-to-income efficiency."),
            ("Segment Performance", 57, "Nonperforming loan (NPL) ratio improved to a multi-year low of 1.7% with conservative loan-loss coverage exceeding 210%. SME and mortgage segments delivered resilient expansion across major Java urban corridors."),
            ("Risk Factors", 25, "Potential rupiah depreciation and competition for affluent retail deposits create modest margin sensitivity. Regulatory digital-banking mandates continue requiring steady cybersecurity investment."),
            ("Capital Allocation", 66, "Free cash generation of $3.62B supported an expanded dividend yield of 3.30% alongside strong internal capital accretion and minimal wholesale debt of $1.72B."),
            ("Guidance & Outlook", 72, "Management is confident in durable mid-to-high single-digit lending expansion, superior asset quality, and steady Net Interest Margin stability across FY2026."),
        ],
    },
    # --- BBRI.JK ---
    {
        "filing_id": "BBRI.JK-FY2024-AR", "ticker": "BBRI.JK", "fiscal_period": "FY2024", "filing_type": "IDX Annual Report",
        "filing_date": "2025-02-26", "title": "Bank Rakyat Indonesia FY2024 Annual Report — Micro Asset Quality Pressures",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": -0.35, "car_5d_pct": -3.10, "car_10d_pct": -4.25, "car_20d_pct": -5.15,
        "sections": [
            ("MD&A", 51, "BBRI.JK posted resilient FY2024 net income of $3.83B equivalent (+0.4% YoY), yet operating margin compressed to 40.39% due to elevated credit-cost provisions in the Kupedes micro-lending portfolio. ROE moderated to 18.9% amid softer grassroots consumption."),
            ("Segment Performance", 59, "Micro and ultra-micro loan delinquencies deteriorated modestly during early 2024 before stabilizing late in the year. Corporate and payroll segments provided partial offset, while BRImo digital banking maintained solid user growth."),
            ("Risk Factors", 27, "Elevated NPL credit cost, persistent inflationary strain on lower-income borrowers, and tighter funding liquidity pose ongoing headwinds. Higher impairment charges and restructuring efforts may pressure near-term earnings."),
            ("Capital Allocation", 68, "Despite elevated provisions, BBRI.JK maintained strong capital adequacy and a generous 6.85% dividend yield to reward shareholders through the credit cleanup cycle."),
            ("Guidance & Outlook", 74, "Management issued cautious FY2025 loan-growth guidance prioritizing underwriting tightening and portfolio remediation over aggressive micro-lending volume expansion."),
        ],
    },
    {
        "filing_id": "BBRI.JK-FY2025-AR", "ticker": "BBRI.JK", "fiscal_period": "FY2025", "filing_type": "IDX Annual Report",
        "filing_date": "2026-02-25", "title": "Bank Rakyat Indonesia FY2025 Annual Report — Credit Cost Stabilization",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": 0.25, "car_5d_pct": -0.65, "car_10d_pct": 0.30, "car_20d_pct": 1.15,
        "sections": [
            ("MD&A", 52, "BBRI.JK stabilized FY2025 operations with revenue growing 4.6% YoY to $12.74B and net profit edging up to $3.92B (18.4% ROE). Disciplined restructuring narrowed credit-cost volatility, though margin pressure remained visible in subsidized KUR lending."),
            ("Segment Performance", 60, "New micro vintage asset quality improved materially compared with FY2024 cohorts. Fee-based income from BRImo and Pegadaian gold-backed lending delivered steady diversification gains."),
            ("Risk Factors", 28, "Incomplete recovery in rural purchasing power and elevated special-mention loans remain key concerns. Sensitivity to BI policy-rate timing and rupiah weakness adds funding-cost uncertainty."),
            ("Capital Allocation", 69, "Strong cash generation funded a leading 7.15% dividend yield while maintaining prudent reserve coverage and total debt of $6.61B against $19.4B cash liquidity."),
            ("Guidance & Outlook", 75, "Management anticipates gradual margin improvement and lower credit-cost drag in late FY2026 as legacy micro restructurings roll off the balance sheet."),
        ],
    },
    # --- BMRI.JK ---
    {
        "filing_id": "BMRI.JK-FY2024-AR", "ticker": "BMRI.JK", "fiscal_period": "FY2024", "filing_type": "IDX Annual Report",
        "filing_date": "2025-02-24", "title": "Bank Mandiri FY2024 Annual Report — Wholesale Growth & Livin' Adoption",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": 0.30, "car_5d_pct": 1.55, "car_10d_pct": 2.15, "car_20d_pct": 2.80,
        "sections": [
            ("MD&A", 46, "Bank Mandiri (BMRI.JK) delivered solid FY2024 revenue of $9.22B (+9.1% YoY) and net profit of $3.52B, sustaining strong ROE of 21.8%. Wholesale corporate lending growth outpaced industry averages while CASA deposits reached 74%."),
            ("Segment Performance", 54, "Livin' by Mandiri and Kopra corporate portals accelerated cash-management ecosystems with record fee growth. Infrastructure, energy transition, and agribusiness borrowers expanded loan utilization cleanly."),
            ("Risk Factors", 23, "Competition for low-cost institutional deposits created moderate cost-of-funds pressure and narrowed NIM slightly. Global commodity swings remain a risk for export-oriented wholesale clients."),
            ("Capital Allocation", 62, "Capital ratios supported a robust 5.95% dividend yield alongside consistent digital capex investment and $16.95B in liquid cash assets."),
            ("Guidance & Outlook", 68, "Management forecasts healthy FY2025 loan growth led by corporate ecosystems while maintaining disciplined credit quality and low NPL ratios near 1.2%."),
        ],
    },
    {
        "filing_id": "BMRI.JK-FY2025-AR", "ticker": "BMRI.JK", "fiscal_period": "FY2025", "filing_type": "IDX Annual Report",
        "filing_date": "2026-02-23", "title": "Bank Mandiri FY2025 Annual Report — Ecosystem CASA & Operating Leverage",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": 0.65, "car_5d_pct": 2.55, "car_10d_pct": 3.40, "car_20d_pct": 4.25,
        "sections": [
            ("MD&A", 47, "BMRI.JK achieved strong FY2025 operating expansion with revenue rising 8.2% YoY to $9.98B, net income reaching $3.85B, and ROE climbing to 22.0%. Operating margin improved to 51.20% on favorable funding mix and disciplined opex control."),
            ("Segment Performance", 55, "Wholesale-to-retail payroll capture strengthened recurring CASA inflows while digital fee income surged on merchant QRIS transactions. Asset quality stayed exceptionally stable with low credit-cost run rates."),
            ("Risk Factors", 24, "Macroeconomic slowdown in major trading partners or sudden interest-rate volatility could temper corporate capex appetite and deposit growth."),
            ("Capital Allocation", 63, "Free cash generation reached $3.56B, underwriting an attractive 6.20% dividend yield and maintaining fortress balance-sheet liquidity."),
            ("Guidance & Outlook", 69, "Management remains confident in durable double-digit fee expansion and resilient profitability across FY2026 underpinned by Kopra institutional stickiness."),
        ],
    },
    # --- TLKM.JK ---
    {
        "filing_id": "TLKM.JK-FY2024-AR", "ticker": "TLKM.JK", "fiscal_period": "FY2024", "filing_type": "IDX Annual Report",
        "filing_date": "2025-03-21", "title": "Telkom Indonesia FY2024 Annual Report — FMC Integration & Mobile Competition",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": -0.20, "car_5d_pct": -2.65, "car_10d_pct": -3.50, "car_20d_pct": -4.40,
        "sections": [
            ("MD&A", 44, "Telkom Indonesia (TLKM.JK) recorded sluggish FY2024 revenue of $9.46B (+0.5% YoY) while net income declined 3.9% to $1.49B. Intense mobile data price competition compressed operating margin to 28.33% and weakened ROE to 17.2%."),
            ("Segment Performance", 52, "Telkomsel faced persistent ARPU pressure from aggressive low-tier starter-pack discounting by competitors. IndiHome fixed-broadband integration progressed smoothly but encountered modest residential churn."),
            ("Risk Factors", 20, "Heavy 5G spectrum obligations, elevated fiber depreciation, and structural pricing erosion create profitability headwinds. Regulatory interconnection policy uncertainty further constrains margin visibility."),
            ("Capital Allocation", 60, "Management lifted dividend yield to 6.25% to support shareholder returns despite slightly lower free cash flow of $1.71B and higher debt of $4.79B."),
            ("Guidance & Outlook", 66, "FY2025 outlook remains cautious with low single-digit revenue growth contingent on rational industry pricing and improved enterprise data-center utilization."),
        ],
    },
    {
        "filing_id": "TLKM.JK-FY2025-AR", "ticker": "TLKM.JK", "fiscal_period": "FY2025", "filing_type": "IDX Annual Report",
        "filing_date": "2026-03-20", "title": "Telkom Indonesia FY2025 Annual Report — Data Center Push & Margin Headwinds",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": 0.15, "car_5d_pct": -1.85, "car_10d_pct": -2.40, "car_20d_pct": -2.95,
        "sections": [
            ("MD&A", 45, "TLKM.JK reported muted FY2025 revenue of $9.62B (+1.7% YoY) with operating margin slipping slightly to 27.49% and net income edging down to $1.47B. Legacy voice and SMS shrinkage continued acting as a drag on consolidated performance."),
            ("Segment Performance", 53, "Hyperscale data-center capacity expansion in Cikarang and Batam generated constructive momentum, yet IndiHome ARPU softness and mobile price pressure offset much of the incremental gain."),
            ("Risk Factors", 21, "Prolonged mobile price wars, rising tower-lease inflation, and capital-allocation scrutiny around subsidiary restructurings present downside risks to earnings recovery."),
            ("Capital Allocation", 61, "Stable operating cash flow sustained a 6.60% dividend yield, though net debt climbed modestly to $3.23B as fiber and AI-ready data center CapEx remained elevated."),
            ("Guidance & Outlook", 67, "Management targets gradual margin stabilization through fixed-mobile convergence cross-sell and tighter opex rationalization, though recovery remains dependent on competitor discipline."),
        ],
    },
    # --- ASII.JK ---
    {
        "filing_id": "ASII.JK-FY2024-AR", "ticker": "ASII.JK", "fiscal_period": "FY2024", "filing_type": "IDX Annual Report",
        "filing_date": "2025-02-27", "title": "Astra International FY2024 Annual Report — Resilient 2W & Mining Services",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": -0.10, "car_5d_pct": -0.80, "car_10d_pct": -1.25, "car_20d_pct": -1.70,
        "sections": [
            ("MD&A", 40, "Astra International (ASII.JK) delivered steady FY2024 revenue of $20.88B (+4.6% YoY) and flat net income of $2.15B. Operating margin softened to 12.88% as weaker domestic four-wheel wholesale volumes weighed on automotive margins."),
            ("Segment Performance", 48, "Two-wheel motorcycle sales remained resilient alongside stable financial-services financing, while heavy equipment and coal-contracting revenues faced normalization from prior record commodity prices."),
            ("Risk Factors", 19, "Rising Chinese EV entrant competition threatens domestic market share and creates pricing pressure across entry-level passenger vehicles. Thermal coal transition risk adds long-term valuation uncertainty."),
            ("Capital Allocation", 56, "Astra maintained a generous 9.40% dividend yield supported by diversified cash flows, $2.74B in cash, and selective investments in healthcare and digital mobility."),
            ("Guidance & Outlook", 61, "Management issued cautious near-term automotive commentary given soft consumer credit demand and heightened electric-vehicle competition heading into FY2025."),
        ],
    },
    {
        "filing_id": "ASII.JK-FY2025-AR", "ticker": "ASII.JK", "fiscal_period": "FY2025", "filing_type": "IDX Annual Report",
        "filing_date": "2026-02-26", "title": "Astra International FY2025 Annual Report — EV Transition & Auto Softness",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": -0.45, "car_5d_pct": -3.35, "car_10d_pct": -4.60, "car_20d_pct": -5.50,
        "sections": [
            ("MD&A", 41, "ASII.JK experienced a modest FY2025 contraction with revenue falling 2.2% YoY to $20.42B and net income declining 7.2% to $2.00B (14.9% ROE). Lower 4W wholesale volume and commodity-price softness compressed operating margin to 12.29%."),
            ("Segment Performance", 49, "Domestic automotive dealers faced discount pressure and delayed buyer demand amid elevated financing rates. Heavy-equipment sales slowed and mining margin erosion weighed on United Tractors contributions."),
            ("Risk Factors", 20, "Accelerating EV disruption, regulatory emission penalties, and sluggish middle-class income growth pose significant downside exposure and potential impairment risks across legacy distribution assets."),
            ("Capital Allocation", 57, "Dividend yield remained high at 9.10% despite lower free cash flow of $1.72B, while total debt rose to $6.68B to fund hybrid-vehicle retooling and renewable energy ventures."),
            ("Guidance & Outlook", 62, "Management expects challenging first-half FY2026 conditions with delayed recovery in four-wheel demand, emphasizing cost reductions and defensive balance-sheet stability."),
        ],
    },
    # --- ICBP.JK ---
    {
        "filing_id": "ICBP.JK-FY2024-AR", "ticker": "ICBP.JK", "fiscal_period": "FY2024", "filing_type": "IDX Annual Report",
        "filing_date": "2025-03-26", "title": "Indofood CBP FY2024 Annual Report — Resilient Noodles & FX Stabilization",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": 0.20, "car_5d_pct": 1.45, "car_10d_pct": 2.05, "car_20d_pct": 2.75,
        "sections": [
            ("MD&A", 37, "Indofood CBP (ICBP.JK) posted solid FY2024 revenue of $4.58B (+6.9% YoY) and net profit growth of 12.9% to $0.50B. Instant noodle gross margin expanded favorably on moderated wheat and palm oil input costs."),
            ("Segment Performance", 43, "Domestic Indonesia and overseas Pinehill noodle operations delivered healthy volume expansion and strong brand pricing power. Dairy and snack foods achieved steady profitability improvements."),
            ("Risk Factors", 17, "Foreign currency volatility in USD-denominated global bonds and Middle East/Africa operating markets introduces non-operating earnings fluctuation and hedging risk."),
            ("Capital Allocation", 50, "Strong free cash flow of $0.73B lowered total debt to $2.71B while raising cash reserves to $1.45B and lifting the dividend yield to 2.15%."),
            ("Guidance & Outlook", 55, "Management anticipates steady FY2025 volume growth supported by resilient staple demand, stable commodity input prices, and disciplined marketing efficiency."),
        ],
    },
    {
        "filing_id": "ICBP.JK-FY2025-AR", "ticker": "ICBP.JK", "fiscal_period": "FY2025", "filing_type": "IDX Annual Report",
        "filing_date": "2026-03-25", "title": "Indofood CBP FY2025 Annual Report — Margin Expansion & Deleveraging",
        "benchmark_ticker": "^JKSE", "benchmark_return_5d_pct": 0.50, "car_5d_pct": 2.30, "car_10d_pct": 3.15, "car_20d_pct": 4.00,
        "sections": [
            ("MD&A", 38, "ICBP.JK delivered strong FY2025 execution with revenue advancing 6.9% YoY to $4.90B, operating margin expanding to 22.68%, and net income rising 12.9% to $0.56B (18.8% ROE). Consistent brand leadership anchored durable consumer demand."),
            ("Segment Performance", 44, "Pinehill international noodle markets delivered record operating profit contribution with healthy volume momentum across Saudi Arabia, Egypt, and Nigeria. Domestic nutrition and beverages posted improving distribution efficiency."),
            ("Risk Factors", 18, "Agricultural commodity swings and localized currency depreciation remain moderate watch items, partially mitigated by proactive procurement and disciplined pricing adjustments."),
            ("Capital Allocation", 51, "Accelerated deleveraging reduced total debt to $2.54B while cash strengthened to $1.69B, supporting a higher 2.40% dividend yield and resilient balance-sheet flexibility."),
            ("Guidance & Outlook", 56, "Management is confident in healthy mid-to-high single-digit FY2026 growth, expanding cash conversion, and superior defensive profitability across staple categories."),
        ],
    },
]
