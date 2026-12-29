"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

import { consumeSsePost, downloadTextFile, FINPULSE_URL, fmtCell, fmtMs, fmtPct } from "@/lib/api";
import type { Issuer, RagQueryResponse, RetrievedChunk } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";
import MetricHelp from "@/components/MetricHelp";
import { HatchedProgressBar } from "@/components/MicroCharts";

interface Props {
  issuers: Issuer[];
  initialTicker: string | null;
  onClearInitialTicker: () => void;
  onInspectTrace: (traceId: string) => void;
  onOpenFilingReader: (filingId: string, chunkId?: string) => void;
  onDataMutated: () => void;
  onNotify: (tone: "success" | "error" | "info", msg: string) => void;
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
  onOpenFilingReader,
  onDataMutated,
  onNotify,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const didBootRef = useRef(false);

  const [query, setQuery] = useState(SAMPLE_PROMPTS[0].full);
  const [mode, setMode] = useState<"hybrid" | "bm25" | "dense">("hybrid");
  const [market, setMarket] = useState<string>("ALL");
  const [ticker, setTicker] = useState<string>("");
  const [stressTest, setStressTest] = useState(false);

  const [loading, setLoading] = useState(true);
  const [stageMsg, setStageMsg] = useState<string>("Initializing retrieval…");
  const [error, setError] = useState<string | null>(null);
  const [thread, setThread] = useState<RagQueryResponse[]>([]);
  const [activeTurnIdx, setActiveTurnIdx] = useState<number>(0);
  const [activeChunkId, setActiveChunkId] = useState<string | null>(null);
  const [showRankTable, setShowRankTable] = useState(false);

  const result = thread[activeTurnIdx] ?? null;

  const runQuery = useCallback(
    async (
      qText: string,
      qMode: "hybrid" | "bm25" | "dense",
      qMarket: string,
      qTicker: string,
      qStress: boolean,
      appendThread = true
    ) => {
      const trimmed = qText.trim();
      if (!trimmed) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setLoading(true);
      setStageMsg(`Searching corpus via ${qMode.toUpperCase()}…`);
      setError(null);

      try {
        const res = await consumeSsePost<RagQueryResponse>(
          "/api/rag/stream",
          {
            query: trimmed,
            mode: qMode,
            market: qMarket === "ALL" ? null : qMarket,
            ticker: qTicker || null,
            top_k: 5,
            hallucination_stress_test: qStress,
          },
          {
            signal: ctrl.signal,
            onEvent: (ev, data) => {
              if (ev === "stage" && typeof data.message === "string") setStageMsg(data.message);
            },
          }
        );

        setThread((prev) => {
          const next = appendThread ? [...prev.slice(-5), res] : [res];
          setActiveTurnIdx(next.length - 1);
          return next;
        });
        setActiveChunkId(res.retrieved_chunks[0]?.chunk_id || null);
        onDataMutated();
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Retrieval stream failed.");
      } finally {
        if (abortRef.current === ctrl) {
          setLoading(false);
          setStageMsg("");
        }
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
      void runQuery(nextQ, mode, "ALL", initialTicker, stressTest, true);
    } else if (!didBootRef.current) {
      didBootRef.current = true;
      void runQuery(SAMPLE_PROMPTS[0].full, "hybrid", "ALL", "", false, false);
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

  const unsupported = result?.grounding.unsupported_claims_count ?? 0;
  const faithPct = (result?.grounding.faithfulness_score ?? 0) * 100;
  const verifiedCount = result?.grounding.claims.filter((c) => c.status === "GROUNDED").length || 0;
  const badgeTone =
    unsupported > 0
      ? "bg-[var(--sem-red-soft)] text-[var(--sem-red)]"
      : faithPct < 80
      ? "bg-[var(--sem-amber-soft)] text-[var(--sem-amber)]"
      : "bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)]";

  const handleExportBrief = () => {
    if (!result) return;
    const lines = [
      `# Research Brief — ${result.query}`,
      "",
      `- **Mode:** ${result.mode.toUpperCase()} (${result.runtime_used})`,
      `- **Faithfulness:** ${faithPct.toFixed(1)}% (${verifiedCount}/${result.grounding.total_claims} verified, ${unsupported} unsupported)`,
      `- **Trace ID:** \`${result.trace_id}\``,
      "",
      "## Synthesis",
      result.answer,
      "",
      "## Cited Filings",
      ...result.retrieved_chunks.slice(0, 4).map(
        (c, i) => `${i + 1}. **${c.ticker} ${c.fiscal_period}** (§${c.section}, p.${c.page_number}) — "${c.content}"`
      ),
    ];
    downloadTextFile(`research-brief-${result.trace_id.slice(0, 8)}.md`, lines.join("\n"), "text/markdown");
    onNotify("success", "Exported cited Markdown research brief.");
  };

  return (
    <div className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6">
      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-12">
        {/* Main Editorial Research & Answer Card (8 cols) */}
        <div className="card-surface p-6 sm:p-8 xl:col-span-8 space-y-6">
          {/* Sleek Search Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runQuery(query, mode, market, ticker, stressTest, true);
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
                placeholder="Ask anything across US & IDX filings (press / to focus)…"
                className="min-h-[46px] w-full bg-transparent px-3 py-3 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !query.trim()}
                aria-label="Run search"
                aria-busy={loading}
                className="btn-primary mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px]"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" strokeWidth={1.85} />}
              </button>
            </div>

            {/* Clean Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  options={MODE_OPTIONS}
                  value={mode}
                  ariaLabel="Retrieval strategy"
                  size="xs"
                  onChange={(next) => {
                    setMode(next);
                    void runQuery(query, next, market, ticker, stressTest, false);
                  }}
                />
                <select
                  aria-label="Market filter"
                  value={market}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMarket(val);
                    setTicker("");
                    void runQuery(query, mode, val, "", stressTest, false);
                  }}
                  className="h-8 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-2.5 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-strong)] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All markets</option>
                  <option value="US">US 10-K</option>
                  <option value="IDX">IDX Annual</option>
                </select>
                <select
                  aria-label="Issuer filter"
                  value={ticker}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTicker(val);
                    void runQuery(query, mode, market, val, stressTest, false);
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

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={stressTest}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setStressTest(on);
                    void runQuery(query, mode, market, ticker, on, false);
                  }}
                  className="accent-[#BE123C]"
                />
                <FlaskConical className="h-3 w-3 text-[var(--sem-red)]" strokeWidth={1.8} />
                <span>Stress test judge</span>
              </label>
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
                    void runQuery(p.full, mode, "ALL", "", stressTest, true);
                  }}
                  className="tap-press rounded-[6px] bg-[var(--bg-well)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {p.short}
                </button>
              ))}
              <button
                type="button"
                disabled={thread.length === 0}
                onClick={() => {
                  setThread([]);
                  setActiveTurnIdx(0);
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className={`tap-press ml-auto inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--bg-well)] hover:text-[var(--text-primary)] cursor-pointer ${
                  thread.length === 0 ? "invisible pointer-events-none" : ""
                }`}
              >
                <Plus className="h-3 w-3" />
                New thread
              </button>
            </div>
          </form>

          {/* Compact Multi-Turn Thread Strip */}
          {thread.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {thread.map((t, i) => (
                <button
                  key={t.trace_id}
                  type="button"
                  onClick={() => {
                    setActiveTurnIdx(i);
                    setQuery(t.query);
                    setActiveChunkId(t.retrieved_chunks[0]?.chunk_id || null);
                  }}
                  className={`shrink-0 max-w-[200px] truncate rounded-[6px] px-2.5 py-1 text-[11.5px] cursor-pointer ${
                    i === activeTurnIdx
                      ? "bg-[var(--text-primary)] text-white font-medium"
                      : "bg-[var(--bg-well)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  Turn {i + 1}: {t.query}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">
              {error}
            </div>
          )}

          {/* Cited Sources Strip (strict single-line header + fixed 88px card height eliminates mobile CLS) */}
          <section aria-label="Cited sources" className="space-y-3">
            <div className="flex min-h-[20px] flex-nowrap items-center justify-between gap-2">
              <h2 className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]">
                Sources
                <MetricHelp
                  title="Hybrid RRF Retrieval"
                  body="Combines sparse BM25 lexical ranks and dense 128-d semantic cosine ranks using Reciprocal Rank Fusion (1 / (60 + rank))."
                  align="left"
                />
              </h2>
              <span className="inline-flex min-w-0 max-w-[68%] items-center gap-1.5 truncate whitespace-nowrap text-[12px] text-[var(--text-muted)] tabular-nums">
                {loading && stageMsg ? (
                  <>
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[var(--text-primary)]" />
                    <span className="truncate">{stageMsg}</span>
                  </>
                ) : result ? (
                  `Top ${citedChunks.length} of ${result.retrieved_chunks.length} (${result.vector_backend === "pgvector_cosine_ann" ? "pgvector ANN" : "NumPy cosine"})`
                ) : (
                  "Retrieving top passages…"
                )}
              </span>
            </div>

            {loading && !result ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-busy="true">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="skeleton h-[88px] rounded-[10px]" />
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
                      onClick={() => {
                        setActiveChunkId(chunk.chunk_id);
                        if (window.innerWidth < 1280) onOpenFilingReader(chunk.filing_id, chunk.chunk_id);
                      }}
                      className={`tap-press flex h-[88px] flex-col justify-between overflow-hidden rounded-[10px] border p-3 text-left cursor-pointer ${
                        selected
                          ? "border-[var(--text-primary)] bg-[var(--bg-well)] shadow-2xs"
                          : "border-[var(--border-subtle)] bg-white hover:border-[var(--border-strong)] hover:bg-[var(--bg-well)]/60"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1.5">
                        <span className="truncate font-mono text-[11.5px] font-medium text-[var(--text-primary)]">
                          {chunk.ticker}
                        </span>
                        <span
                          className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-medium tabular-nums ${
                            selected ? "bg-[var(--text-primary)] text-white" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-[var(--text-primary)]">{chunk.section}</p>
                        <p className="mt-0.5 truncate text-[11px] tabular-nums text-[var(--text-muted)]">
                          {chunk.fiscal_period}, p.{chunk.page_number}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>

          {/* Clean Flowing Editorial Answer with Per-Claim Faithfulness Status */}
          <section aria-label="Answer" className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
            <h2 className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]">
              Answer
              <MetricHelp
                title="Claim-Level Grounding Judge"
                body="Checks every sentence against its cited passage using unit-aware numeric equivalence ($7.48B = $7,480M) and token overlap. Toggle Stress test judge to verify hallucination flagging."
                align="left"
              />
            </h2>

            {loading && !result ? (
              <div className="min-h-[590px] space-y-3 sm:min-h-[470px] xl:min-h-[480px]" aria-busy="true">
                <div className="skeleton h-4 w-11/12 rounded-[6px]" />
                <div className="skeleton h-4 w-5/6 rounded-[6px]" />
                <div className="skeleton h-4 w-10/12 rounded-[6px]" />
                <div className="skeleton h-4 w-2/3 rounded-[6px]" />
                <div className="skeleton mt-4 h-[160px] w-full rounded-[10px]" />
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
                  const isBad = claim.status === "UNSUPPORTED";
                  const isPart = claim.status === "PARTIAL";
                  return (
                    <p
                      key={`${claim.chunk_id}-${idx}`}
                      className={`max-w-[65ch] text-[15px] leading-[1.74] ${
                        isBad
                          ? "rounded-[8px] border border-rose-200 bg-[var(--sem-red-soft)] px-3 py-2 text-[var(--sem-red)]"
                          : "text-[var(--text-primary)]/90"
                      }`}
                    >
                      {claim.text}{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveChunkId(claim.chunk_id);
                          const ch = result.retrieved_chunks.find((c) => c.chunk_id === claim.chunk_id);
                          if (ch && window.innerWidth < 1280) onOpenFilingReader(ch.filing_id, ch.chunk_id);
                        }}
                        title={`${claim.status} — ${claim.note} (${claim.ticker} ${claim.fiscal_period} p.${claim.page_number})`}
                        className={`tap-press inline-flex h-[18px] min-w-[18px] -translate-y-[1px] items-center justify-center rounded-full px-1 align-middle text-[10.5px] font-medium tabular-nums cursor-pointer ${
                          isBad
                            ? "bg-[var(--sem-red)] text-white"
                            : isActive
                            ? "bg-[var(--text-primary)] text-white"
                            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--text-primary)] hover:text-white"
                        }`}
                      >
                        {num}
                      </button>
                      {(isBad || isPart) && (
                        <span
                          title={claim.note}
                          className={`ml-2 inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 align-middle text-[10px] font-medium ${
                            isBad
                              ? "bg-rose-100 text-[var(--sem-red)]"
                              : "bg-[var(--sem-amber-soft)] text-[var(--sem-amber)]"
                          }`}
                        >
                          {isBad ? <ShieldAlert className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                          {claim.status}
                        </span>
                      )}
                    </p>
                  );
                })}
              </div>
            ) : (
              <p className="text-[13.5px] text-[var(--text-muted)]">
                No matching passages found under the active filter. Clear the market or issuer filter and search again.
              </p>
            )}

            {/* Unified Inline SQL Comparison Table (when RAG+SQL router triggers) */}
            {result?.sql_comparison && result.sql_comparison.rows.length > 0 && (
              <div className="inner-well overflow-hidden border border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5 text-[11.5px]">
                  <span className="font-medium text-[var(--text-primary)]">Structured financial comparison (sqlglot verified)</span>
                  <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] text-[var(--text-muted)]">{result.sql_comparison.rows.length} rows</span>
                </div>
                <div className="desk-scroll overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                        {result.sql_comparison.columns.map((col) => {
                          const isNum = result.sql_comparison!.rows.some((r) => typeof r[col] === "number");
                          return (
                            <th key={col} className={`whitespace-nowrap px-3 py-2 first:pl-4 last:pr-4 ${isNum ? "text-right" : ""}`}>
                              {col}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                      {result.sql_comparison.rows.slice(0, 6).map((row, idx) => (
                        <tr key={idx}>
                          {result.sql_comparison!.columns.map((col) => {
                            const isNum = result.sql_comparison!.rows.some((r) => typeof r[col] === "number");
                            return (
                              <td
                                key={col}
                                className={`whitespace-nowrap px-3 py-2 first:pl-4 last:pr-4 ${
                                  isNum ? "text-right text-[var(--text-primary)]" : col === "ticker" ? "font-mono font-medium text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
                                }`}
                              >
                                {fmtCell(col, row[col])}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Honest Dynamic Verification & Actions Footer */}
            {result && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4 text-[12px] text-[var(--text-muted)]">
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className={`status-tag ${badgeTone}`}>
                    {unsupported > 0 ? (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    ) : faithPct < 80 ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                    )}
                    {verifiedCount}/{result.grounding.total_claims} verified ({fmtPct(faithPct, 0)})
                    {unsupported > 0 ? `, ${unsupported} unsupported` : ""}
                  </span>
                  <span>{fmtMs(result.telemetry.total_latency_ms)}</span>
                  <span>${result.telemetry.est_cost_usd.toFixed(4)}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportBrief}
                    className="btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
                    Brief
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRankTable((v) => !v)}
                    aria-expanded={showRankTable}
                    className="tap-press inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-well)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <span>Rank fusion</span>
                    <ChevronDown className={`chevron-rot h-3.5 w-3.5 ${showRankTable ? "rotate-180" : "rotate-0"}`} />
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

            {result && result.retrieved_chunks.length > 0 && (
              <div className="collapse-grid" data-open={showRankTable ? "true" : "false"}>
                <div className="collapse-inner">
                  <div className="inner-well overflow-hidden">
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
                              className={`interactive-row cursor-pointer ${activeChunk?.chunk_id === c.chunk_id ? "bg-white/90" : "hover:bg-white/60"}`}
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
                              <td className="px-4 py-2.5 text-right font-medium text-[var(--text-primary)]">{c.rrf_score.toFixed(4)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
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
                    <span className="font-mono text-[12px] font-medium text-[var(--text-primary)]">{activeChunk.ticker}</span>
                    <span className="text-[12px] text-[var(--text-muted)]">{activeChunk.fiscal_period}</span>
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

              <blockquote className="inner-well p-4 text-[13.5px] leading-[1.7] text-[var(--text-secondary)]">
                “{activeChunk.content}”
              </blockquote>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenFilingReader(activeChunk.filing_id, activeChunk.chunk_id)}
                  className="btn-secondary inline-flex h-8 flex-1 items-center justify-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <BookOpen className="h-3.5 w-3.5" strokeWidth={1.7} />
                  Read full filing
                </button>
                {FINPULSE_URL && (
                  <a
                    href={`${FINPULSE_URL.replace(/\/$/, "")}/?mode=backtest&symbol=${encodeURIComponent(activeChunk.ticker)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary inline-flex h-8 items-center gap-1 px-2.5 text-[12px] font-medium"
                  >
                    FinPulse
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="space-y-3">
                <p className="text-[12px] font-medium text-[var(--text-muted)]">Retrieval signals</p>
                <div className="space-y-3 text-[12px]">
                  <div>
                    <div className="mb-1.5 flex justify-between">
                      <span className="text-[var(--text-secondary)]">Hybrid RRF</span>
                      <span className="font-medium tabular-nums text-[var(--text-primary)]">{activeChunk.rrf_score.toFixed(4)}</span>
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
                      <span className="tabular-nums text-[var(--text-secondary)]">{activeChunk.bm25_score.toFixed(2)}</span>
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
                      <span className="tabular-nums text-[var(--text-secondary)]">{activeChunk.dense_score.toFixed(3)}</span>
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

              <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-4">
                <div className="pr-3">
                  <span className="block text-[11.5px] text-[var(--text-muted)]">LM tone polarity</span>
                  <span
                    className={`mt-1 inline-flex items-center gap-1 text-[16px] font-medium tabular-nums ${
                      activeChunk.sentiment_polarity >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"
                    }`}
                  >
                    {activeChunk.sentiment_polarity >= 0 ? <TrendingUp className="h-3.5 w-3.5 shrink-0" /> : <TrendingDown className="h-3.5 w-3.5 shrink-0" />}
                    {activeChunk.sentiment_polarity >= 0 ? "+" : ""}
                    {activeChunk.sentiment_polarity.toFixed(3)}
                  </span>
                </div>
                <div className="pl-4">
                  <span className="block text-[11.5px] text-[var(--text-muted)]">Benchmark 5D CAR</span>
                  <span
                    className={`mt-1 inline-flex items-center gap-1 text-[16px] font-medium tabular-nums ${
                      activeChunk.car_5d_pct >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"
                    }`}
                  >
                    {activeChunk.car_5d_pct >= 0 ? <TrendingUp className="h-3.5 w-3.5 shrink-0" /> : <TrendingDown className="h-3.5 w-3.5 shrink-0" />}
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
