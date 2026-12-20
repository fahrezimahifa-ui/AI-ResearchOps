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
} from "lucide-react";

import { apiPost, fmtMs, fmtPct } from "@/lib/api";
import type { Issuer, RagQueryResponse, RetrievedChunk } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";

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
  const [loading, setLoading] = useState(false);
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

  // Build stable 1-based citation numbering mapped to chunk_id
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
    <div className="flex-1 flex flex-col xl:flex-row min-w-0">
      {/* Main Perplexity-Style Reading & Query Column */}
      <div className="flex-1 min-w-0 bg-white">
        <div className="mx-auto max-w-[780px] px-4 sm:px-8 py-6 sm:py-8 space-y-7">
          {/* Sleek Search Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runQuery(query, mode, market, ticker);
            }}
            className="space-y-3"
          >
            <div className="relative flex items-center rounded-xl border border-zinc-200 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)] focus-within:border-zinc-400 focus-within:ring-4 focus-within:ring-zinc-950/[0.04] transition-all">
              <Search className="ml-3.5 h-4 w-4 text-zinc-400 shrink-0" />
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
                className="w-full bg-transparent px-3 py-3 text-[14px] text-zinc-950 placeholder:text-zinc-400 focus:outline-none min-h-[46px]"
              />
              <button
                type="submit"
                disabled={loading || !query.trim()}
                aria-label="Run search"
                aria-busy={loading}
                className="btn-press mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" />
                )}
              </button>
            </div>

            {/* Quiet Controls Strip */}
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
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 min-h-[36px] text-xs text-zinc-700 hover:border-zinc-300 focus:outline-none cursor-pointer"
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
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 min-h-[36px] text-xs font-mono text-zinc-700 hover:border-zinc-300 focus:outline-none cursor-pointer"
                >
                  <option value="">All issuers</option>
                  {filteredIssuers.map((i) => (
                    <option key={i.ticker} value={i.ticker}>
                      {i.ticker}
                    </option>
                  ))}
                </select>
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
                    className="rounded-md px-2 py-1 text-[11.5px] text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
                  >
                    {p.short}
                  </button>
                ))}
              </div>
            </div>
          </form>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Perplexity-Style Horizontal Source Strip */}
          {citedChunks.length > 0 && (
            <section aria-label="Cited sources" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-medium text-zinc-500">Sources</h2>
                {result && (
                  <span className="text-xs text-zinc-400 tabular-nums">
                    Top {citedChunks.length} of {result.retrieved_chunks.length} retrieved
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {citedChunks.map((chunk, idx) => {
                  const selected = activeChunk?.chunk_id === chunk.chunk_id;
                  return (
                    <button
                      key={chunk.chunk_id}
                      type="button"
                      onClick={() => setActiveChunkId(chunk.chunk_id)}
                      className={`btn-press text-left rounded-xl border p-3 cursor-pointer ${
                        selected
                          ? "border-zinc-900 bg-zinc-50/90 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                          : "border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-1.5">
                        <span className="font-mono text-[11.5px] font-semibold text-zinc-950 truncate">
                          {chunk.ticker}
                        </span>
                        <span
                          className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums ${
                            selected
                              ? "bg-zinc-950 text-white"
                              : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </div>
                      <p className="text-[12px] text-zinc-700 font-medium truncate">
                        {chunk.section}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                        {chunk.fiscal_period}, p.{chunk.page_number}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Clean Flowing Answer (Zero Giant Inline Pill Banners) */}
          <section aria-label="Answer" className="space-y-4">
            <h2 className="text-xs font-medium text-zinc-500">Answer</h2>

            {loading && !result ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-4 bg-zinc-100 rounded w-11/12" />
                <div className="h-4 bg-zinc-100 rounded w-5/6" />
                <div className="h-4 bg-zinc-100 rounded w-10/12" />
                <div className="h-4 bg-zinc-100 rounded w-2/3" />
              </div>
            ) : result && result.grounding.claims.length > 0 ? (
              <div className="space-y-4">
                {result.grounding.claims.map((claim, idx) => {
                  const num = indexByChunkId.get(claim.chunk_id) || idx + 1;
                  const isActive = activeChunk?.chunk_id === claim.chunk_id;
                  return (
                    <p
                      key={`${claim.chunk_id}-${idx}`}
                      className="text-[15px] leading-[1.75] text-zinc-800 max-w-[65ch]"
                    >
                      {claim.text}{" "}
                      <button
                        type="button"
                        onClick={() => setActiveChunkId(claim.chunk_id)}
                        title={`${claim.ticker} ${claim.fiscal_period} ${claim.section} p.${claim.page_number}`}
                        className={`btn-press inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10.5px] font-semibold tabular-nums align-middle -translate-y-[1px] cursor-pointer ${
                          isActive
                            ? "bg-zinc-950 text-white"
                            : "bg-zinc-100 text-zinc-600 hover:bg-zinc-900 hover:text-white"
                        }`}
                      >
                        {num}
                      </button>
                    </p>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-zinc-500">
                No matching passages found under the active filter. Clear the market or issuer filter and search again.
              </p>
            )}

            {/* Quiet Single-Line Verification & Actions Footer */}
            {result && (
              <div className="pt-4 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
                <div className="flex flex-wrap items-center gap-4 tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-zinc-700 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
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
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer"
                  >
                    <span>Rank fusion</span>
                    {showRankTable ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onInspectTrace(result.trace_id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950 transition-colors cursor-pointer"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Inspect trace
                  </button>
                </div>
              </div>
            )}

            {/* Progressive Disclosure: RRF Rank Fusion Breakdown */}
            {showRankTable && result && result.retrieved_chunks.length > 0 && (
              <div className="view-enter rounded-xl border border-zinc-200 overflow-hidden">
                <div className="overflow-x-auto desk-scroll">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-100 bg-zinc-50 text-zinc-500">
                        <th className="px-4 py-2.5 font-medium">#</th>
                        <th className="px-3 py-2.5 font-medium">Filing</th>
                        <th className="px-3 py-2.5 font-medium text-right">BM25</th>
                        <th className="px-3 py-2.5 font-medium text-right">Dense</th>
                        <th className="px-4 py-2.5 font-medium text-right">RRF score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {result.retrieved_chunks.map((c) => (
                        <tr
                          key={c.chunk_id}
                          onClick={() => setActiveChunkId(c.chunk_id)}
                          className={`cursor-pointer transition-colors ${
                            activeChunk?.chunk_id === c.chunk_id
                              ? "bg-zinc-100/80"
                              : "hover:bg-zinc-50"
                          }`}
                        >
                          <td className="px-4 py-2.5 tabular-nums text-zinc-400">{c.rank}</td>
                          <td className="px-3 py-2.5">
                            <span className="font-mono font-medium text-zinc-950">{c.ticker}</span>{" "}
                            <span className="text-zinc-600">
                              {c.fiscal_period} {c.section}, p.{c.page_number}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-zinc-600">
                            #{c.bm25_rank}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-zinc-600">
                            #{c.dense_rank}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-zinc-950">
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
      </div>

      {/* Right-Hand Minimal Source Passage Inspector */}
      <aside className="xl:w-[400px] 2xl:w-[430px] shrink-0 border-t xl:border-t-0 xl:border-l border-zinc-200 bg-[#FAFAFA]">
        {activeChunk ? (
          <div key={activeChunk.chunk_id} className="panel-enter xl:sticky xl:top-12 p-5 sm:p-6 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-950 text-[11px] font-semibold text-white tabular-nums">
                    {activeNumber}
                  </span>
                  <span className="font-mono text-xs font-semibold text-zinc-950">
                    {activeChunk.ticker}
                  </span>
                  <span className="text-xs text-zinc-400">{activeChunk.fiscal_period}</span>
                </div>
                <h3 className="text-[15px] font-semibold tracking-tight text-zinc-950 truncate">
                  {activeChunk.company_name}
                </h3>
                <p className="text-xs text-zinc-500">
                  {activeChunk.section}, Page {activeChunk.page_number} ({activeChunk.filing_date})
                </p>
              </div>
              <FileText className="h-4 w-4 text-zinc-400 shrink-0 mt-1" />
            </div>

            {/* Clean Verbatim Passage */}
            <blockquote className="rounded-xl border border-zinc-200 bg-white p-4 text-[13.5px] leading-[1.7] text-zinc-700 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              “{activeChunk.content}”
            </blockquote>

            {/* Minimal Monochrome Signal Breakdown */}
            <div className="space-y-3">
              <p className="text-xs font-medium text-zinc-500">Retrieval scores</p>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between mb-1.5">
                    <span className="text-zinc-600">Hybrid RRF</span>
                    <span className="font-mono font-medium text-zinc-950 tabular-nums">
                      {activeChunk.rrf_score.toFixed(4)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-200/80 overflow-hidden">
                    <div
                      className="bar-enter h-full rounded-full bg-zinc-950"
                      style={{ width: `${Math.min(100, (activeChunk.rrf_score / maxRrf) * 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between mb-1.5">
                    <span className="text-zinc-600">BM25 lexical (rank #{activeChunk.bm25_rank})</span>
                    <span className="font-mono text-zinc-700 tabular-nums">
                      {activeChunk.bm25_score.toFixed(2)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-200/80 overflow-hidden">
                    <div
                      className="bar-enter h-full rounded-full bg-zinc-500"
                      style={{ width: `${Math.min(100, (activeChunk.bm25_score / 22) * 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between mb-1.5">
                    <span className="text-zinc-600">Dense cosine (rank #{activeChunk.dense_rank})</span>
                    <span className="font-mono text-zinc-700 tabular-nums">
                      {activeChunk.dense_score.toFixed(3)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-200/80 overflow-hidden">
                    <div
                      className="bar-enter h-full rounded-full bg-zinc-400"
                      style={{ width: `${Math.min(100, Math.max(6, activeChunk.dense_score * 100))}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Quiet Filing Tone & Return Footer */}
            <div className="pt-4 border-t border-zinc-200/80 grid grid-cols-2 gap-4">
              <div>
                <span className="text-[11.5px] text-zinc-500 block">Filing sentiment</span>
                <span
                  className={`text-sm font-semibold tabular-nums mt-0.5 block ${
                    activeChunk.sentiment_polarity >= 0 ? "text-emerald-600" : "text-red-600"
                  }`}
                >
                  {activeChunk.sentiment_polarity >= 0 ? "+" : ""}
                  {activeChunk.sentiment_polarity.toFixed(3)}
                </span>
              </div>
              <div>
                <span className="text-[11.5px] text-zinc-500 block">Post-filing 5D CAR</span>
                <span
                  className={`text-sm font-semibold tabular-nums mt-0.5 block ${
                    activeChunk.car_5d_pct >= 0 ? "text-emerald-600" : "text-red-600"
                  }`}
                >
                  {fmtPct(activeChunk.car_5d_pct, 2, true)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-zinc-400">
            Select a source to inspect the passage.
          </div>
        )}
      </aside>
    </div>
  );
}
