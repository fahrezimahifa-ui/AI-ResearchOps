"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

import { apiPost, fmtMs, fmtPct } from "@/lib/api";
import type { Issuer, RagQueryResponse, RetrievedChunk } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";
import { HatchedProgressBar } from "@/components/MicroCharts";

interface Props {
  issuers: Issuer[];
  initialTicker: string | null;
  onClearInitialTicker: () => void;
  onInspectTrace: (traceId: string) => void;
  onDataMutated: () => void;
}

const SAMPLE_PROMPTS = [
  {
    short: "BBCA CASA vs JPM credit",
    full: "Compare BBCA.JK FY2025 CASA ratio and NPL discipline with JPM credit caution",
  },
  {
    short: "NVDA Blackwell margins",
    full: "How did NVDA Blackwell rack-scale demand and export controls shape FY2025 margins?",
  },
  {
    short: "IDX micro loan stress",
    full: "Which Indonesian bank faced rising bad loans in grassroots micro-lending during 2024?",
  },
  {
    short: "MSFT GPU CapEx vs FCF",
    full: "Explain MSFT Azure AI depreciation risk versus FY2025 free cash flow growth",
  },
];

const MODE_OPTIONS = [
  { id: "hybrid", label: "Hybrid" },
  { id: "bm25", label: "BM25" },
  { id: "dense", label: "Dense" },
] as const;

export default function RagCopilotView({
  issuers,
  initialTicker,
  onClearInitialTicker,
  onInspectTrace,
  onDataMutated,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(SAMPLE_PROMPTS[0].full);
  const [mode, setMode] = useState<"hybrid" | "bm25" | "dense">("hybrid");
  const [market, setMarket] = useState<string>("ALL");
  const [ticker, setTicker] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RagQueryResponse | null>(null);
  const [activeChunkId, setActiveChunkId] = useState<string | null>(null);
  const [showRankTable, setShowRankTable] = useState(false);

  const runQuery = useCallback(
    async (
      qText: string,
      qMode: "hybrid" | "bm25" | "dense",
      qMarket: string,
      qTicker: string
    ) => {
      const trimmed = qText.trim();
      if (!trimmed) return;
      setLoading(true);
      setError(null);
      try {
        const res = await apiPost<RagQueryResponse>("/api/rag/query", {
          query: trimmed,
          mode: qMode,
          market: qMarket === "ALL" ? null : qMarket,
          ticker: qTicker || null,
          top_k: 5,
        });
        setResult(res);
        setActiveChunkId(res.retrieved_chunks[0]?.chunk_id || null);
        onDataMutated();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Retrieval query failed.");
      } finally {
        setLoading(false);
      }
    },
    [onDataMutated]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (initialTicker) {
      const nextQ = `Summarize ${initialTicker} FY2025 revenue drivers, risk factors, and guidance`;
      setTicker(initialTicker);
      setQuery(nextQ);
      setMarket("ALL");
      onClearInitialTicker();
      runQuery(nextQ, mode, "ALL", initialTicker);
    } else if (!result) {
      runQuery(SAMPLE_PROMPTS[0].full, "hybrid", "ALL", "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTicker]);

  const citedChunks: RetrievedChunk[] = result ? result.retrieved_chunks.slice(0, 4) : [];
  const indexByChunkId = new Map<string, number>();
  citedChunks.forEach((c, i) => indexByChunkId.set(c.chunk_id, i + 1));

  const activeChunk: RetrievedChunk | null =
    result?.retrieved_chunks.find((c) => c.chunk_id === activeChunkId) ||
    citedChunks[0] ||
    null;

  const activeNumber = activeChunk ? indexByChunkId.get(activeChunk.chunk_id) || activeChunk.rank : 1;
  const maxRrf = Math.max(...(result?.retrieved_chunks.map((c) => c.rrf_score) || [0.01]), 0.001);

  const filteredIssuers = issuers.filter((i) => (market === "ALL" ? true : i.market === market));
  const verifiedCount =
    result?.grounding.claims.filter((c) => c.status === "GROUNDED").length || 0;

  return (
    <div className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6">
      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-12">
        {/* Main Editorial Research & Answer Card (8 cols) */}
        <div className="card-surface p-6 sm:p-8 xl:col-span-8 space-y-6">
          {/* Sleek Search Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runQuery(query, mode, market, ticker);
            }}
            className="space-y-3"
          >
            <div className="relative flex items-center rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xs focus-within:border-[var(--text-primary)] focus-within:ring-4 focus-within:ring-black/[0.04] transition-all">
              <Search className="ml-3.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.7} />
              <label htmlFor="rag-query-input" className="sr-only">
                Ask about corporate filings
              </label>
              <input
                ref={inputRef}
                id="rag-query-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask anything across 24 US and IDX filings…"
                className="min-h-[46px] w-full bg-transparent px-3 py-3 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !query.trim()}
                aria-label="Run search"
                aria-busy={loading}
                className="btn-primary mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px]"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" strokeWidth={1.85} />
                )}
              </button>
            </div>

            {/* Clean Controls & Sample Prompts */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  options={MODE_OPTIONS}
                  value={mode}
                  ariaLabel="Retrieval strategy"
                  size="xs"
                  onChange={(next) => {
                    setMode(next);
                    runQuery(query, next, market, ticker);
                  }}
                />

                <label htmlFor="rag-market-select" className="sr-only">
                  Market
                </label>
                <select
                  id="rag-market-select"
                  value={market}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMarket(val);
                    setTicker("");
                    runQuery(query, mode, val, "");
                  }}
                  className="h-8 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-2.5 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-strong)] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All markets</option>
                  <option value="US">US 10-K</option>
                  <option value="IDX">IDX Annual</option>
                </select>

                <label htmlFor="rag-ticker-select" className="sr-only">
                  Issuer
                </label>
                <select
                  id="rag-ticker-select"
                  value={ticker}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTicker(val);
                    runQuery(query, mode, market, val);
                  }}
                  className="h-8 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-2.5 font-mono text-[12px] text-[var(--text-primary)] hover:border-[var(--border-strong)] focus:outline-none cursor-pointer"
                >
                  <option value="">All issuers</option>
                  {filteredIssuers.map((i) => (
                    <option key={i.ticker} value={i.ticker}>
                      {i.ticker}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SAMPLE_PROMPTS.map((p) => (
                <button
                  key={p.short}
                  type="button"
                  onClick={() => {
                    setQuery(p.full);
                    setMarket("ALL");
                    setTicker("");
                    runQuery(p.full, mode, "ALL", "");
                  }}
                  className="tap-press rounded-[6px] bg-[var(--bg-well)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {p.short}
                </button>
              ))}
            </div>
          </form>

          {error && (
            <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">
              {error}
            </div>
          )}

          {/* Cited Sources Strip (reserved skeleton height prevents Tablet/Phone CLS) */}
          <section aria-label="Cited sources" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[12px] font-medium text-[var(--text-muted)]">Sources</h2>
              <span className="text-[12px] text-[var(--text-muted)] tabular-nums">
                {result
                  ? `Top ${citedChunks.length} of ${result.retrieved_chunks.length} retrieved`
                  : "Retrieving top passages…"}
              </span>
            </div>

            {loading && !result ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-busy="true">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="skeleton h-[86px] rounded-[10px]" />
                ))}
              </div>
            ) : citedChunks.length > 0 ? (
              <div
                key={result?.trace_id ?? "sources"}
                className={`panel-enter grid grid-cols-2 gap-3 sm:grid-cols-4 transition-opacity duration-150 ${
                  loading ? "opacity-65" : "opacity-100"
                }`}
              >
                {citedChunks.map((chunk, idx) => {
                  const selected = activeChunk?.chunk_id === chunk.chunk_id;
                  return (
                    <button
                      key={chunk.chunk_id}
                      type="button"
                      onClick={() => setActiveChunkId(chunk.chunk_id)}
                      className={`tap-press rounded-[10px] border p-3 text-left cursor-pointer ${
                        selected
                          ? "border-[var(--text-primary)] bg-[var(--bg-well)] shadow-2xs"
                          : "border-[var(--border-subtle)] bg-white hover:border-[var(--border-strong)] hover:bg-[var(--bg-well)]/60"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-1.5">
                        <span className="truncate font-mono text-[11.5px] font-medium text-[var(--text-primary)]">
                          {chunk.ticker}
                        </span>
                        <span
                          className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-medium tabular-nums ${
                            selected
                              ? "bg-[var(--text-primary)] text-white"
                              : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </div>
                      <p className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                        {chunk.section}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-[var(--text-muted)]">
                        {chunk.fiscal_period}, p.{chunk.page_number}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>

          {/* Clean Flowing Editorial Answer */}
          <section aria-label="Answer" className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
            <h2 className="text-[12px] font-medium text-[var(--text-muted)]">Answer</h2>

            {loading && !result ? (
              <div className="min-h-[240px] space-y-3" aria-busy="true">
                <div className="skeleton h-4 w-11/12 rounded-[6px]" />
                <div className="skeleton h-4 w-5/6 rounded-[6px]" />
                <div className="skeleton h-4 w-10/12 rounded-[6px]" />
                <div className="skeleton h-4 w-2/3 rounded-[6px]" />
              </div>
            ) : result && result.grounding.claims.length > 0 ? (
              <div
                key={result.trace_id}
                className={`panel-enter space-y-4 transition-opacity duration-150 ${
                  loading ? "opacity-65" : "opacity-100"
                }`}
              >
                {result.grounding.claims.map((claim, idx) => {
                  const num = indexByChunkId.get(claim.chunk_id) || idx + 1;
                  const isActive = activeChunk?.chunk_id === claim.chunk_id;
                  return (
                    <p
                      key={`${claim.chunk_id}-${idx}`}
                      className="max-w-[65ch] text-[15px] leading-[1.74] text-[var(--text-primary)]/90"
                    >
                      {claim.text}{" "}
                      <button
                        type="button"
                        onClick={() => setActiveChunkId(claim.chunk_id)}
                        title={`${claim.ticker} ${claim.fiscal_period} ${claim.section} p.${claim.page_number}`}
                        className={`tap-press inline-flex h-[18px] min-w-[18px] -translate-y-[1px] items-center justify-center rounded-full px-1 align-middle text-[10.5px] font-medium tabular-nums cursor-pointer ${
                          isActive
                            ? "bg-[var(--text-primary)] text-white"
                            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--text-primary)] hover:text-white"
                        }`}
                      >
                        {num}
                      </button>
                    </p>
                  );
                })}
              </div>
            ) : (
              <p className="text-[13.5px] text-[var(--text-muted)]">
                No matching passages found under the active filter. Clear the market or issuer filter and search again.
              </p>
            )}

            {/* Quiet Verification & Actions Footer */}
            {result && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4 text-[12px] text-[var(--text-muted)]">
                <div className="flex flex-wrap items-center gap-4 tabular-nums">
                  <span className="status-tag bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    {verifiedCount}/{result.grounding.total_claims} claims verified (
                    {fmtPct(result.grounding.faithfulness_score * 100, 0)})
                  </span>
                  <span>{fmtMs(result.telemetry.total_latency_ms)}</span>
                  <span>${result.telemetry.est_cost_usd.toFixed(4)}</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRankTable((v) => !v)}
                    aria-expanded={showRankTable}
                    className="tap-press inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-well)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <span>Rank fusion</span>
                    <ChevronDown
                      className={`chevron-rot h-3.5 w-3.5 ${showRankTable ? "rotate-180" : "rotate-0"}`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onInspectTrace(result.trace_id)}
                    className="btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium"
                  >
                    <Activity className="h-3.5 w-3.5" strokeWidth={1.7} />
                    Inspect trace
                  </button>
                </div>
              </div>
            )}

            {/* Progressive Disclosure: RRF Rank Fusion Table */}
            {showRankTable && result && result.retrieved_chunks.length > 0 && (
              <div className="panel-enter inner-well overflow-hidden">
                <div className="desk-scroll overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                        <th className="px-4 py-2.5 font-medium">#</th>
                        <th className="px-3 py-2.5 font-medium">Filing</th>
                        <th className="px-3 py-2.5 text-right font-medium">BM25</th>
                        <th className="px-3 py-2.5 text-right font-medium">Dense</th>
                        <th className="px-4 py-2.5 text-right font-medium">RRF score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                      {result.retrieved_chunks.map((c) => (
                        <tr
                          key={c.chunk_id}
                          onClick={() => setActiveChunkId(c.chunk_id)}
                          className={`cursor-pointer transition-colors ${
                            activeChunk?.chunk_id === c.chunk_id
                              ? "bg-white/90"
                              : "hover:bg-white/60"
                          }`}
                        >
                          <td className="px-4 py-2.5 text-[var(--text-muted)]">{c.rank}</td>
                          <td className="px-3 py-2.5">
                            <span className="font-mono font-medium text-[var(--text-primary)]">{c.ticker}</span>{" "}
                            <span className="text-[var(--text-secondary)]">
                              {c.fiscal_period} {c.section}, p.{c.page_number}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">#{c.bm25_rank}</td>
                          <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">#{c.dense_rank}</td>
                          <td className="px-4 py-2.5 text-right font-medium text-[var(--text-primary)]">
                            {c.rrf_score.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right Floating Source Passage Inspector Card (4 cols) */}
        <aside className="card-surface p-6 xl:sticky xl:top-[76px] xl:col-span-4">
          {loading && !activeChunk ? (
            <div className="space-y-4" aria-busy="true">
              <div className="skeleton h-14 rounded-[10px]" />
              <div className="skeleton h-36 rounded-[10px]" />
              <div className="skeleton h-28 rounded-[10px]" />
            </div>
          ) : activeChunk ? (
            <div key={activeChunk.chunk_id} className="panel-enter space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--text-primary)] text-[11px] font-medium text-white tabular-nums">
                      {activeNumber}
                    </span>
                    <span className="font-mono text-[12px] font-medium text-[var(--text-primary)]">
                      {activeChunk.ticker}
                    </span>
                    <span className="text-[12px] text-[var(--text-muted)]">
                      {activeChunk.fiscal_period}
                    </span>
                  </div>
                  <h3 className="truncate text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                    {activeChunk.company_name}
                  </h3>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    {activeChunk.section}, Page {activeChunk.page_number} ({activeChunk.filing_date})
                  </p>
                </div>
                <FileText className="mt-1 h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.7} />
              </div>

              {/* Concentric Verbatim Passage Well */}
              <blockquote className="inner-well p-4 text-[13.5px] leading-[1.7] text-[var(--text-secondary)]">
                “{activeChunk.content}”
              </blockquote>

              {/* Retrieval Signal Breakdown with Hatched Fill Bars */}
              <div className="space-y-3">
                <p className="text-[12px] font-medium text-[var(--text-muted)]">Retrieval signals</p>
                <div className="space-y-3 text-[12px]">
                  <div>
                    <div className="mb-1.5 flex justify-between">
                      <span className="text-[var(--text-secondary)]">Hybrid RRF</span>
                      <span className="font-medium tabular-nums text-[var(--text-primary)]">
                        {activeChunk.rrf_score.toFixed(4)}
                      </span>
                    </div>
                    <HatchedProgressBar
                      segments={[
                        { ratio: Math.min(0.95, Math.max(0.08, activeChunk.rrf_score / maxRrf)), tone: "ink" },
                        { ratio: Math.max(0.05, 1 - activeChunk.rrf_score / maxRrf), tone: "hatched-muted" },
                      ]}
                      height={6}
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex justify-between">
                      <span className="text-[var(--text-secondary)]">BM25 lexical (rank #{activeChunk.bm25_rank})</span>
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        {activeChunk.bm25_score.toFixed(2)}
                      </span>
                    </div>
                    <HatchedProgressBar
                      segments={[
                        { ratio: Math.min(0.95, Math.max(0.08, activeChunk.bm25_score / 22)), tone: "emerald" },
                        { ratio: Math.max(0.05, 1 - activeChunk.bm25_score / 22), tone: "muted" },
                      ]}
                      height={6}
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex justify-between">
                      <span className="text-[var(--text-secondary)]">Dense cosine (rank #{activeChunk.dense_rank})</span>
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        {activeChunk.dense_score.toFixed(3)}
                      </span>
                    </div>
                    <HatchedProgressBar
                      segments={[
                        { ratio: Math.min(0.95, Math.max(0.08, activeChunk.dense_score)), tone: "ink" },
                        { ratio: Math.max(0.05, 1 - activeChunk.dense_score), tone: "muted" },
                      ]}
                      height={6}
                    />
                  </div>
                </div>
              </div>

              {/* Clean Hairline Filing Sentiment & Return Footer */}
              <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-4">
                <div className="pr-3">
                  <span className="block text-[11.5px] text-[var(--text-muted)]">Filing sentiment</span>
                  <span
                    className={`mt-1 inline-flex items-center gap-1 text-[16px] font-medium tabular-nums ${
                      activeChunk.sentiment_polarity >= 0
                        ? "text-[var(--sem-emerald)]"
                        : "text-[var(--sem-red)]"
                    }`}
                  >
                    {activeChunk.sentiment_polarity >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    )}
                    {activeChunk.sentiment_polarity >= 0 ? "+" : ""}
                    {activeChunk.sentiment_polarity.toFixed(3)}
                  </span>
                </div>
                <div className="pl-4">
                  <span className="block text-[11.5px] text-[var(--text-muted)]">Post-filing 5D CAR</span>
                  <span
                    className={`mt-1 inline-flex items-center gap-1 text-[16px] font-medium tabular-nums ${
                      activeChunk.car_5d_pct >= 0
                        ? "text-[var(--sem-emerald)]"
                        : "text-[var(--sem-red)]"
                    }`}
                  >
                    {activeChunk.car_5d_pct >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    )}
                    {fmtPct(activeChunk.car_5d_pct, 2, true)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
              Select a source to inspect its verbatim passage.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
