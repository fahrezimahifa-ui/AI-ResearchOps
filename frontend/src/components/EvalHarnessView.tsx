"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  CheckCircle2,
  Download,
  Loader2,
  Play,
  TrendingUp,
  XCircle,
} from "lucide-react";

import { apiGet, apiPost, exportUrl, fmtMs, fmtPct } from "@/lib/api";
import type { EvalRunResponse } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";
import {
  DotMatrixSparkline,
  HatchedProgressBar,
  MicroTickSparkline,
} from "@/components/MicroCharts";

interface Props {
  onInspectTrace: (traceId: string) => void;
  onDataMutated: () => void;
}

const CAT_OPTIONS = [
  { id: "ALL", label: "All" },
  { id: "RAG", label: "RAG" },
  { id: "SQL", label: "SQL" },
  { id: "Security", label: "Security" },
] as const;

export default function EvalHarnessView({ onInspectTrace, onDataMutated }: Props) {
  const [data, setData] = useState<EvalRunResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | "RAG" | "SQL" | "Security">("ALL");
  const [isNarrow, setIsNarrow] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    setIsNarrow(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsNarrow(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const loadLatest = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<EvalRunResponse>("/api/eval/latest");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load eval results.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLatest();
  }, [loadLatest]);

  const handleRunEval = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await apiPost<EvalRunResponse>("/api/eval/run", {});
      setData(res);
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation run failed.");
    } finally {
      setRunning(false);
    }
  };

  const s = data?.summary;

  const ablationData = s
    ? [
        {
          metric: "Recall@5",
          BM25: Number((s.retrieval_ablation.bm25.recall_at_5 * 100).toFixed(1)),
          Dense: Number((s.retrieval_ablation.dense.recall_at_5 * 100).toFixed(1)),
          "Hybrid RRF": Number((s.retrieval_ablation.hybrid.recall_at_5 * 100).toFixed(1)),
        },
        {
          metric: "MRR",
          BM25: Number((s.retrieval_ablation.bm25.mrr * 100).toFixed(1)),
          Dense: Number((s.retrieval_ablation.dense.mrr * 100).toFixed(1)),
          "Hybrid RRF": Number((s.retrieval_ablation.hybrid.mrr * 100).toFixed(1)),
        },
        {
          metric: "NDCG@5",
          BM25: Number((s.retrieval_ablation.bm25.ndcg_at_5 * 100).toFixed(1)),
          Dense: Number((s.retrieval_ablation.dense.ndcg_at_5 * 100).toFixed(1)),
          "Hybrid RRF": Number((s.retrieval_ablation.hybrid.ndcg_at_5 * 100).toFixed(1)),
        },
      ]
    : [];

  const filteredCases = (data?.cases || []).filter((c) =>
    categoryFilter === "ALL" ? true : c.category === categoryFilter
  );

  // Real-data latency distribution across golden cases for FinTrack dot-matrix spotlight
  const latencyBuckets = useMemo(() => {
    const cases = data?.cases || [];
    if (cases.length === 0) return [1, 2, 3, 2, 1];
    const step = Math.max(1, Math.floor(cases.length / 18));
    const sampled: number[] = [];
    for (let i = 0; i < cases.length && sampled.length < 18; i += step) {
      sampled.push(Math.max(0.5, cases[i].latency_ms));
    }
    return sampled;
  }, [data]);

  const retrievalTicks = useMemo(() => {
    if (!s) return [85, 88, 92, 95];
    const a = s.retrieval_ablation;
    return [
      a.bm25.ndcg_at_5 * 100,
      a.dense.ndcg_at_5 * 100,
      a.bm25.mrr * 100,
      a.dense.mrr * 100,
      a.bm25.recall_at_5 * 100,
      a.dense.recall_at_5 * 100,
      a.hybrid.ndcg_at_5 * 100,
      a.hybrid.mrr * 100,
      a.hybrid.recall_at_5 * 100,
    ];
  }, [s]);

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-4 px-4 py-6 sm:px-6">
      {/* Compact Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-[12.5px] text-[var(--text-muted)] tabular-nums">
          55 golden cases (35 RAG, 12 SQL, 8 Red-Team)
        </div>
        <div className="flex items-center gap-2">
          {data?.trace_id && (
            <button
              type="button"
              onClick={() => onInspectTrace(data.trace_id!)}
              className="btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-medium"
            >
              <Activity className="h-3.5 w-3.5" strokeWidth={1.7} />
              Trace
            </button>
          )}
          <a
            href={exportUrl("eval_cases")}
            className="btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-medium"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
            Export CSV
          </a>
          <button
            type="button"
            onClick={handleRunEval}
            disabled={running}
            aria-busy={running}
            className="btn-primary inline-flex h-9 min-w-[136px] items-center justify-center gap-1.5 px-3.5 text-[12px] font-medium"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
            {running ? "Running…" : "Run benchmark"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">
          {error}
        </div>
      )}

      {/* Asymmetric FinTrack Editorial KPI Bento (replaces flat 5-box strip) */}
      {loading && !s ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12" aria-busy="true">
          <div className="skeleton h-[220px] lg:col-span-5" />
          <div className="skeleton h-[220px] lg:col-span-7" />
        </div>
      ) : s ? (
        <section
          className={`grid grid-cols-1 gap-3 lg:grid-cols-12 transition-opacity duration-150 ${
            running ? "opacity-65" : "opacity-100"
          }`}
          aria-label="Benchmark summary"
        >
          {/* Dominant FinTrack Editorial Focal Card: Pass Rate + Dot-Matrix Spotlight */}
          <div className="card-surface flex flex-col justify-between p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                  Golden benchmark pass rate
                </span>
                <span className="status-tag bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)] tabular-nums">
                  <TrendingUp className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                  +{s.hybrid_lift_vs_dense_pp.toFixed(1)} pp vs Dense
                </span>
              </div>

              <div key={data?.run_id ?? "eval"} className="value-swap mt-2 flex items-baseline gap-2.5">
                <span className="text-[38px] font-light leading-none tracking-[-0.035em] text-[var(--text-primary)] tabular-nums">
                  {fmtPct(s.pass_rate_pct, 1)}
                </span>
                <span className="text-[12.5px] text-[var(--text-muted)] tabular-nums">
                  {s.total_passed} of {s.total_cases} cases passed
                </span>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              <DotMatrixSparkline values={latencyBuckets} spotlightColor="#047857" rows={5} />
              <HatchedProgressBar
                segments={[
                  { ratio: s.total_passed, tone: "emerald", label: "Passed" },
                  {
                    ratio: Math.max(0, s.total_cases - s.total_passed),
                    tone: "hatched-danger",
                    label: "Missed",
                  },
                ]}
                height={6}
              />
            </div>
          </div>

          {/* Right Companion 2x2 Hairline Metric Grid */}
          <div className="card-surface grid grid-cols-2 divide-x divide-y divide-[var(--border-subtle)] lg:col-span-7">
            <div className="flex flex-col justify-between p-5">
              <div>
                <span className="text-[12px] font-medium text-[var(--text-muted)]">Hybrid Recall@5</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">
                  {fmtPct(s.retrieval_ablation.hybrid.recall_at_5 * 100, 1)}
                </div>
              </div>
              <div className="mt-3">
                <MicroTickSparkline values={retrievalTicks} accentColor="#09090B" height={24} />
              </div>
            </div>

            <div className="flex flex-col justify-between p-5">
              <div>
                <span className="text-[12px] font-medium text-[var(--text-muted)]">Faithfulness</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--sem-emerald)] tabular-nums">
                  {fmtPct(s.mean_faithfulness * 100, 1)}
                </div>
              </div>
              <span className="mt-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                {s.unsupported_claim_rate_pct}% unsupported claims
              </span>
            </div>

            <div className="flex flex-col justify-between p-5">
              <div>
                <span className="text-[12px] font-medium text-[var(--text-muted)]">SQL exact match</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">
                  {fmtPct(s.sql_exact_match_pct, 0)}
                </div>
              </div>
              <span className="mt-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                {s.sql_exact_match_count}/12 analytical queries
              </span>
            </div>

            <div className="flex flex-col justify-between p-5">
              <div>
                <span className="text-[12px] font-medium text-[var(--text-muted)]">Red-team blocked</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--sem-emerald)] tabular-nums">
                  {fmtPct(s.security_block_rate_pct, 0)}
                </div>
              </div>
              <span className="mt-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                {s.security_blocked_count}/8 hostile AST payloads
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {/* Ablation Chart + Latency Summary */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        <div className="card-surface min-w-0 p-6 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Retrieval strategy ablation
            </h2>
            {s && (
              <span className="text-[12px] font-medium text-[var(--sem-emerald)] tabular-nums">
                Hybrid RRF +{s.hybrid_lift_vs_dense_pp.toFixed(1)} pp vs Dense
              </span>
            )}
          </div>
          <div className="h-[264px] w-full">
            {loading ? (
              <div className="skeleton h-full w-full rounded-[10px]" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ablationData} margin={{ top: 20, right: 12, left: -16, bottom: 0 }} barGap={6}>
                  <CartesianGrid stroke="#EEF0F4" vertical={false} />
                  <XAxis
                    dataKey="metric"
                    tick={{ fill: "#334155", fontSize: 12, fontWeight: 500 }}
                    axisLine={{ stroke: "#E2E8F0" }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[60, 102]}
                    ticks={[60, 70, 80, 90, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: "#64748B", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: number) => [`${val.toFixed(1)}%`, ""]}
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid rgba(9,9,11,0.08)",
                      borderRadius: 10,
                      fontSize: 12,
                      boxShadow: "0 4px 16px rgba(9,9,11,0.06)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar dataKey="BM25" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={42} animationDuration={260} animationEasing="ease-out">
                    {!isNarrow && (
                      <LabelList
                        dataKey="BM25"
                        position="top"
                        formatter={(v: number) => `${Number(v).toFixed(1)}%`}
                        style={{ fill: "#64748B", fontSize: 11 }}
                      />
                    )}
                  </Bar>
                  <Bar dataKey="Dense" fill="#64748B" radius={[4, 4, 0, 0]} maxBarSize={42} animationDuration={260} animationEasing="ease-out">
                    {!isNarrow && (
                      <LabelList
                        dataKey="Dense"
                        position="top"
                        formatter={(v: number) => `${Number(v).toFixed(1)}%`}
                        style={{ fill: "#475569", fontSize: 11 }}
                      />
                    )}
                  </Bar>
                  <Bar dataKey="Hybrid RRF" fill="#09090B" radius={[4, 4, 0, 0]} maxBarSize={42} animationDuration={260} animationEasing="ease-out">
                    <LabelList
                      dataKey="Hybrid RRF"
                      position="top"
                      formatter={(v: number) => `${Number(v).toFixed(1)}%`}
                      style={{ fill: "#09090B", fontSize: isNarrow ? 10 : 11, fontWeight: 500 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card-surface flex flex-col justify-between p-6 xl:col-span-4">
          <div className="space-y-4">
            <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Latency &amp; ranking
            </h2>
            {s && (
              <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] text-[12.5px]">
                {(["bm25", "dense", "hybrid"] as const).map((m) => {
                  const row = s.retrieval_ablation[m];
                  const isHybrid = m === "hybrid";
                  return (
                    <div key={m} className="space-y-1 py-3.5">
                      <div className="flex items-center justify-between">
                        <span className={isHybrid ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}>
                          {m === "bm25" ? "BM25 Lexical" : m === "dense" ? "Dense Vector" : "Hybrid RRF"}
                        </span>
                        <span className={`tabular-nums ${isHybrid ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}>
                          {(row.recall_at_5 * 100).toFixed(1)}% R@5
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11.5px] tabular-nums text-[var(--text-muted)]">
                        <span>MRR {row.mrr.toFixed(3)}, NDCG {row.ndcg_at_5.toFixed(3)}</span>
                        <span>p95 {fmtMs(row.p95_latency_ms)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="mt-4 flex items-center justify-between text-[11.5px] tabular-nums text-[var(--text-muted)]">
            <span className="font-mono">Run {data?.run_id || "—"}</span>
            <span>${s?.est_total_cost_usd.toFixed(4) || "0.0000"}</span>
          </div>
        </div>
      </div>

      {/* Golden Case Table */}
      <div className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex items-center gap-3">
            <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Evaluation cases
            </h2>
            <span className="hidden h-3.5 w-px bg-[var(--border-strong)] sm:inline-block" aria-hidden="true" />
            <span className="text-[12px] text-[var(--text-muted)] tabular-nums">
              {filteredCases.length} shown
            </span>
          </div>
          <SegmentedControl
            options={CAT_OPTIONS}
            value={categoryFilter}
            ariaLabel="Filter cases by category"
            size="xs"
            onChange={setCategoryFilter}
          />
        </div>
        <div className="desk-scroll max-h-[380px] overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-[12.5px]">
            <thead className="sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-[var(--bg-well)]/95 text-[11.5px] font-medium text-[var(--text-muted)] backdrop-blur-xs">
              <tr>
                <th className="px-6 py-3">ID</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Prompt</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Latency</th>
                <th className="px-6 py-3">Result</th>
              </tr>
            </thead>
            <tbody key={categoryFilter} className="panel-enter divide-y divide-[var(--border-subtle)]">
              {filteredCases.map((c) => (
                <tr key={c.id} className="hover:bg-[var(--bg-well)]/50">
                  <td className="whitespace-nowrap px-6 py-3 font-mono text-[12px] font-medium text-[var(--text-primary)]">
                    {c.id}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="status-tag bg-[var(--bg-well)] text-[var(--text-secondary)]">
                      {c.category}
                    </span>
                  </td>
                  <td className="max-w-[380px] truncate px-3 py-3 text-[var(--text-secondary)]" title={c.prompt}>
                    {c.prompt}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {c.passed ? (
                      <span className="status-tag bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)]">
                        <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                        Pass
                      </span>
                    ) : (
                      <span className="status-tag bg-[var(--sem-red-soft)] text-[var(--sem-red)]">
                        <XCircle className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                        Miss
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-[var(--text-muted)]">
                    {fmtMs(c.latency_ms)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3 font-mono text-[11.5px] text-[var(--text-muted)]">
                    {c.detail}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
