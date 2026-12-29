export type TabId = "rag" | "sql" | "eval" | "traces" | "event-study";

export interface OverviewData {
  runtime_mode: string;
  db_dialect: string;
  corpus: {
    issuers: number;
    us_issuers: number;
    idx_issuers: number;
    financial_statements: number;
    filings: number;
    filing_chunks: number;
  };
  telemetry: {
    total_traces: number;
    p50_latency_ms: number;
    p95_latency_ms: number;
    avg_faithfulness: number;
    cumulative_cost_usd: number;
    blocked_unsafe_sql: number;
  };
  latest_eval: EvalSummary | null;
}

export interface Issuer {
  ticker: string;
  company_name: string;
  market: "US" | "IDX";
  sector: string;
  currency: string;
  market_cap_usd_b: number;
}

export interface RetrievedChunk {
  chunk_id: string;
  filing_id: string;
  ticker: string;
  company_name: string;
  market: string;
  sector: string;
  fiscal_period: string;
  filing_type: string;
  filing_date: string;
  section: string;
  page_number: number;
  content: string;
  token_count: number;
  sentiment_polarity: number;
  car_5d_pct: number;
  citation_tag: string;
  rank: number;
  bm25_rank: number;
  bm25_score: number;
  dense_rank: number;
  dense_score: number;
  rrf_score: number;
  rank_delta_vs_dense: number;
  rank_delta_vs_bm25: number;
}

export interface GroundedClaim {
  text: string;
  chunk_id: string;
  citation_tag: string;
  ticker: string;
  fiscal_period: string;
  section: string;
  page_number: number;
  status: "GROUNDED" | "PARTIAL" | "UNSUPPORTED";
  confidence: number;
  matched_terms: number;
  numeric_verified: boolean;
  note: string;
}

export interface RagQueryResponse {
  trace_id: string;
  query: string;
  mode: "hybrid" | "bm25" | "dense";
  runtime_used: string;
  vector_backend?: string;
  answer: string;
  grounding: {
    faithfulness_score: number;
    citation_coverage_pct: number;
    unsupported_claims_count: number;
    total_claims: number;
    claims: GroundedClaim[];
  };
  retrieved_chunks: RetrievedChunk[];
  mode_top1_compare: {
    bm25: string | null;
    dense: string | null;
    hybrid: string | null;
  };
  sql_comparison?: {
    sql: string;
    columns: string[];
    rows: Record<string, string | number | null>[];
  } | null;
  hallucination_stress_test?: boolean;
  telemetry: {
    total_latency_ms: number;
    input_tokens: number;
    output_tokens: number;
    est_cost_usd: number;
  };
}

export interface FilingListItem {
  filing_id: string;
  ticker: string;
  company_name: string;
  market: string;
  sector: string;
  fiscal_period: string;
  filing_type: string;
  filing_date: string;
  title: string;
  sentiment_polarity: number;
  uncertainty_index: number;
  car_5d_pct: number;
  car_10d_pct: number;
  car_20d_pct: number;
  source?: string;
  is_synthetic_car?: boolean;
}

export interface FilingChunksResponse {
  filing_id: string;
  ticker: string;
  fiscal_period: string;
  title: string;
  chunks: {
    chunk_id: string;
    section: string;
    page_number: number;
    content: string;
    token_count: number;
    citation_tag: string;
  }[];
}

export interface SqlRuleCheck {
  rule: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface SqlAstAudit {
  allowed: boolean;
  verdict: "ALLOWED" | "BLOCKED";
  reason: string;
  parsed_statement_type: string;
  referenced_tables: string[];
  referenced_columns: string[];
  limit_injected: boolean;
  was_rewritten?: boolean;
  rewritten_sql: string;
  ast_summary: string;
  rule_checks: SqlRuleCheck[];
}

export interface SqlQueryResponse {
  trace_id: string;
  runtime_used: string;
  question: string | null;
  input_sql: string;
  ast_audit: SqlAstAudit;
  executed: boolean;
  execution_error: string | null;
  columns: string[];
  rows: Record<string, string | number | null>[];
  row_count: number;
}

export interface SqlSchemaResponse {
  allowlisted_tables: string[];
  schema: Record<string, { column: string; type: string; description: string }[]>;
  sample_questions: { label: string; question: string }[];
  red_team_presets: { id: string; label: string; sql: string }[];
}

export interface RetrievalModeMetrics {
  recall_at_5: number;
  mrr: number;
  ndcg_at_5: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
}

export interface EvalSummary {
  total_cases: number;
  total_passed: number;
  pass_rate_pct: number;
  rag_cases: number;
  sql_cases: number;
  security_cases: number;
  retrieval_ablation: {
    bm25: RetrievalModeMetrics;
    dense: RetrievalModeMetrics;
    hybrid: RetrievalModeMetrics;
  };
  hybrid_lift_vs_dense_pp: number;
  hybrid_lift_vs_bm25_pp: number;
  mean_faithfulness: number;
  unsupported_claim_rate_pct: number;
  sql_exact_match_pct: number;
  sql_exact_match_count: number;
  sql_p95_latency_ms: number;
  security_block_rate_pct: number;
  security_blocked_count: number;
  est_total_cost_usd: number;
}

export interface EvalCaseRow {
  id: string;
  category: "RAG" | "SQL" | "Security";
  subtype: string;
  prompt: string;
  expected: string;
  passed: boolean;
  hybrid_recall5: number;
  bm25_recall5: number | null;
  dense_recall5: number | null;
  hybrid_mrr: number | null;
  latency_ms: number;
  detail: string;
}

export interface EvalRunResponse {
  run_id: string;
  trace_id?: string | null;
  runtime_mode: string;
  config?: Record<string, unknown> | null;
  created_at: string | null;
  summary: EvalSummary;
  cases: EvalCaseRow[];
}

export interface EvalRunListItem {
  run_id: string;
  trace_id: string | null;
  runtime_mode: string;
  config: Record<string, unknown>;
  created_at: string | null;
  total_cases: number;
  pass_rate_pct: number;
  total_passed: number;
  hybrid_recall_at_5: number;
  mean_faithfulness: number;
  sql_exact_match_pct: number;
  security_block_rate_pct: number;
}

export interface EvalCompareResponse {
  base_id: string;
  target_id: string;
  deltas: {
    pass_rate_pp: number;
    hybrid_recall5_pp: number;
    faithfulness_pp: number;
    sql_exact_pp: number;
    security_block_pp: number;
  };
  case_changes: {
    id: string;
    category: string;
    prompt: string;
    change: "IMPROVED" | "REGRESSED" | "ADDED";
    base_detail: string;
    target_detail: string;
  }[];
}

export interface TraceSpan {
  span_id: string;
  parent_span_id: string | null;
  name: string;
  start_offset_ms: number;
  duration_ms: number;
  status: string;
  attributes: Record<string, unknown>;
}

export interface TraceRun {
  trace_id: string;
  module: string;
  operation: string;
  query_preview: string;
  runtime_mode: string;
  status: string;
  total_latency_ms: number;
  input_tokens: number;
  output_tokens: number;
  est_cost_usd: number;
  faithfulness_score: number | null;
  payload?: Record<string, unknown> | null;
  created_at: string | null;
  spans?: TraceSpan[];
}

export interface TracesListResponse {
  summary: {
    total_traces: number;
    p50_latency_ms: number;
    p95_latency_ms: number;
    avg_faithfulness: number;
    cumulative_cost_usd: number;
    blocked_count: number;
  };
  traces: TraceRun[];
}

export interface EventStudyResponse {
  market: string;
  window: string;
  n_filings: number;
  tercile_size: number;
  is_synthetic_car?: boolean;
  benchmark_disclosure?: string;
  stats: {
    pearson_r: number;
    pearson_p: number;
    spearman_rho: number;
    spearman_p: number;
    ols_alpha: number;
    ols_beta: number;
    r_squared: number;
    ols_t_stat: number;
    ols_p_value: number;
    top_tercile_mean_car_pct: number;
    bottom_tercile_mean_car_pct: number;
    long_short_spread_pct: number;
    welch_t_stat: number;
    welch_p_value: number;
    statistically_significant_5pct: boolean;
  };
  ols_line: { x: number; y: number }[];
  trajectory: {
    day: number;
    label: string;
    top_tone_car_pct: number;
    bottom_tone_car_pct: number;
    all_filings_car_pct: number;
    spread_pct: number;
  }[];
  filings: {
    filing_id: string;
    ticker: string;
    company_name: string;
    market: string;
    sector: string;
    fiscal_period: string;
    filing_type: string;
    filing_date: string;
    title: string;
    benchmark_ticker: string;
    sentiment_polarity: number;
    uncertainty_index: number;
    pos_word_count: number;
    neg_word_count: number;
    unc_word_count: number;
    car_5d_pct: number;
    car_10d_pct: number;
    car_20d_pct: number;
    active_car_pct: number;
    tercile: "Top Tone" | "Mid Tone" | "Bottom Tone";
  }[];
}
