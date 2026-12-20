"use client";

import { useCallback, useEffect, useState } from "react";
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
  XCircle,
} from "lucide-react";

import { apiGet, apiPost, exportUrl, fmtMs, fmtPct } from "@/lib/api";
import type { EvalRunResponse } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";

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

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6 py-6 space-y-5">
      {/* Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-zinc-500 tabular-nums">
          55 golden cases (35 RAG, 12 SQL, 8 Red-Team)
        </div>
        <div className="flex items-center gap-2">
          {data?.trace_id && (
            <button
              type="button"
              onClick={() => onInspectTrace(data.trace_id!)}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950 cursor-pointer"
            >
              <Activity className="h-3.5 w-3.5" />
              Trace
            </button>
          )}
          <a
            href={exportUrl("eval_cases")}
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
          <button
            type="button"
            onClick={handleRunEval}
            disabled={running}
            aria-busy={running}
            className="btn-press inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer min-w-[134px]"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {running ? "Running…" : "Run benchmark"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Unified Monochrome 5-Metric Strip */}
      {s && (
        <div className="rounded-xl border border-zinc-200 bg-white grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-zinc-100">
          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">Pass rate</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                {fmtPct(s.pass_rate_pct, 1)}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                {s.total_passed}/{s.total_cases}
              </span>
            </div>
          </div>

          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">Hybrid Recall@5</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                {fmtPct(s.retrieval_ablation.hybrid.recall_at_5 * 100, 1)}
              </span>
              <span className="text-xs font-medium text-emerald-600 tabular-nums">
                +{s.hybrid_lift_vs_dense_pp.toFixed(1)} pp
              </span>
            </div>
          </div>

          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">Faithfulness</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-emerald-600 tabular-nums">
                {fmtPct(s.mean_faithfulness * 100, 1)}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                {s.unsupported_claim_rate_pct}% unsupported
              </span>
            </div>
          </div>

          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">SQL exact match</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                {fmtPct(s.sql_exact_match_pct, 0)}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                {s.sql_exact_match_count}/12
              </span>
            </div>
          </div>

          <div className="px-4 py-3.5 col-span-2 lg:col-span-1">
            <span className="text-xs text-zinc-500 block">Red-team blocked</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-emerald-600 tabular-nums">
                {fmtPct(s.security_block_rate_pct, 0)}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                {s.security_blocked_count}/8
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Ablation Chart + Latency Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 rounded-xl border border-zinc-200 bg-white p-5 min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h2 className="text-[14px] font-semibold tracking-tight text-zinc-950">
              Retrieval Strategy Ablation
            </h2>
            {s && (
              <span className="text-xs text-emerald-600 font-medium tabular-nums">
                Hybrid RRF +{s.hybrid_lift_vs_dense_pp.toFixed(1)} pp vs Dense
              </span>
            )}
          </div>
          <div className="h-[270px] w-full">
            {loading ? (
              <div className="h-full w-full bg-zinc-100 rounded-lg animate-pulse" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ablationData} margin={{ top: 20, right: 12, left: -16, bottom: 0 }} barGap={6}>
                  <CartesianGrid stroke="#F4F4F5" vertical={false} />
                  <XAxis
                    dataKey="metric"
                    tick={{ fill: "#3F3F46", fontSize: 12, fontWeight: 500 }}
                    axisLine={{ stroke: "#E4E4E7" }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[60, 102]}
                    ticks={[60, 70, 80, 90, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: "#71717A", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: number) => [`${val.toFixed(1)}%`, ""]}
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #E4E4E7",
                      borderRadius: "8px",
                      fontSize: "12px",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                  <Bar dataKey="BM25" fill="#D4D4D8" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    <LabelList
                      dataKey="BM25"
                      position="top"
                      formatter={(v: number) => `${Number(v).toFixed(1)}%`}
                      style={{ fill: "#71717A", fontSize: 11 }}
                    />
                  </Bar>
                  <Bar dataKey="Dense" fill="#71717A" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    <LabelList
                      dataKey="Dense"
                      position="top"
                      formatter={(v: number) => `${Number(v).toFixed(1)}%`}
                      style={{ fill: "#52525B", fontSize: 11 }}
                    />
                  </Bar>
                  <Bar dataKey="Hybrid RRF" fill="#09090B" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    <LabelList
                      dataKey="Hybrid RRF"
                      position="top"
                      formatter={(v: number) => `${Number(v).toFixed(1)}%`}
                      style={{ fill: "#09090B", fontSize: 11, fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 rounded-xl border border-zinc-200 bg-white p-5 flex flex-col justify-between space-y-4">
          <h2 className="text-[14px] font-semibold tracking-tight text-zinc-950">
            Latency &amp; Ranking
          </h2>
          {s && (
            <div className="divide-y divide-zinc-100 border-y border-zinc-100 text-xs">
              {(["bm25", "dense", "hybrid"] as const).map((m) => {
                const row = s.retrieval_ablation[m];
                const isHybrid = m === "hybrid";
                return (
                  <div key={m} className="py-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className={isHybrid ? "font-semibold text-zinc-950" : "font-medium text-zinc-700"}>
                        {m === "bm25" ? "BM25 Lexical" : m === "dense" ? "Dense Vector" : "Hybrid RRF"}
                      </span>
                      <span className={`tabular-nums ${isHybrid ? "font-semibold text-zinc-950" : "text-zinc-700"}`}>
                        {(row.recall_at_5 * 100).toFixed(1)}% R@5
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                      <span>MRR {row.mrr.toFixed(3)}, NDCG {row.ndcg_at_5.toFixed(3)}</span>
                      <span>p95 {fmtMs(row.p95_latency_ms)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>Run {data?.run_id || "—"}</span>
            <span>${s?.est_total_cost_usd.toFixed(4) || "0.0000"}</span>
          </div>
        </div>
      </div>

      {/* Golden Case Table */}
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[14px] font-semibold tracking-tight text-zinc-950">
            Evaluation Cases
          </h2>
          <SegmentedControl
            options={CAT_OPTIONS}
            value={categoryFilter}
            ariaLabel="Filter cases by category"
            size="xs"
            onChange={setCategoryFilter}
          />
        </div>
        <div className="overflow-x-auto desk-scroll max-h-[380px]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-zinc-50/95 border-b border-zinc-100 text-zinc-500 z-10">
              <tr>
                <th className="px-4 py-2.5 font-medium">ID</th>
                <th className="px-3 py-2.5 font-medium">Type</th>
                <th className="px-3 py-2.5 font-medium">Prompt</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium text-right">Latency</th>
                <th className="px-4 py-2.5 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filteredCases.map((c) => (
                <tr key={c.id} className="hover:bg-zinc-50/70 transition-colors">
                  <td className="px-4 py-2.5 font-mono font-medium text-zinc-900 whitespace-nowrap">
                    {c.id}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600">
                      {c.category}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-zinc-700 max-w-[380px] truncate" title={c.prompt}>
                    {c.prompt}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {c.passed ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Pass
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                        <XCircle className="h-3.5 w-3.5" />
                        Miss
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-zinc-500 whitespace-nowrap">
                    {fmtMs(c.latency_ms)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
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
