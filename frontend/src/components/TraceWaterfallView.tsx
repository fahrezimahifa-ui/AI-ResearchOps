"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";

import { apiGet, exportUrl, fmtMs, fmtPct } from "@/lib/api";
import type { TraceRun, TraceSpan, TracesListResponse } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";

interface Props {
  initialTraceId: string | null;
}

const MODULE_OPTIONS = [
  { id: "ALL", label: "All" },
  { id: "rag", label: "RAG" },
  { id: "sql", label: "SQL" },
  { id: "eval", label: "Eval" },
  { id: "quant", label: "Quant" },
] as const;

function spanBarColor(name: string, status: string): string {
  if (status === "BLOCKED" || status === "ERROR") return "#DC2626";
  if (name.includes("retrieval")) return "#09090B";
  if (name.includes("ast") || name.includes("guard")) return "#2563EB";
  if (name.includes("synthesis") || name.includes("judge")) return "#059669";
  if (name.includes("sql") || name.includes("exec")) return "#D97706";
  return "#71717A";
}

export default function TraceWaterfallView({ initialTraceId }: Props) {
  const [data, setData] = useState<TracesListResponse | null>(null);
  const [moduleFilter, setModuleFilter] = useState<"ALL" | "rag" | "sql" | "eval" | "quant">("ALL");
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(initialTraceId);
  const [detail, setDetail] = useState<TraceRun | null>(null);
  const [activeSpan, setActiveSpan] = useState<TraceSpan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = moduleFilter === "ALL" ? "" : `?module=${moduleFilter}`;
      const res = await apiGet<TracesListResponse>(`/api/traces${qs}`);
      setData(res);
      setSelectedTraceId((prev) => {
        if (initialTraceId && res.traces.some((t) => t.trace_id === initialTraceId)) {
          return initialTraceId;
        }
        if (prev && res.traces.some((t) => t.trace_id === prev)) return prev;
        return res.traces[0]?.trace_id || null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load traces.");
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, initialTraceId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedTraceId) return;
    apiGet<TraceRun>(`/api/traces/${selectedTraceId}`)
      .then((res) => {
        setDetail(res);
        const childSpans = (res.spans || []).filter((s) => s.parent_span_id !== null);
        const richest =
          childSpans.reduce<TraceSpan | null>(
            (best, cur) => (!best || cur.duration_ms > best.duration_ms ? cur : best),
            null
          ) ||
          res.spans?.[0] ||
          null;
        setActiveSpan(richest);
      })
      .catch(() => {});
  }, [selectedTraceId]);

  const totalDuration = Math.max(detail?.total_latency_ms || 1, 0.5);

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6 py-6 space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          options={MODULE_OPTIONS}
          value={moduleFilter}
          ariaLabel="Filter traces by module"
          size="xs"
          onChange={setModuleFilter}
        />

        <div className="flex items-center gap-2">
          <a
            href={exportUrl("traces")}
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
          <button
            type="button"
            onClick={loadList}
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Unified Telemetry Strip */}
      {data && (
        <div className="rounded-xl border border-zinc-200 bg-white grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-zinc-100">
          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">Traces</span>
            <span className="text-xl font-semibold tracking-tight tabular-nums block mt-0.5">
              {data.summary.total_traces}
            </span>
          </div>
          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">p50 latency</span>
            <span className="text-xl font-semibold tracking-tight tabular-nums block mt-0.5">
              {fmtMs(data.summary.p50_latency_ms)}
            </span>
          </div>
          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">p95 latency</span>
            <span className="text-xl font-semibold tracking-tight tabular-nums block mt-0.5">
              {fmtMs(data.summary.p95_latency_ms)}
            </span>
          </div>
          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">Avg faithfulness</span>
            <span className="text-xl font-semibold tracking-tight text-emerald-600 tabular-nums block mt-0.5">
              {fmtPct(data.summary.avg_faithfulness * 100, 1)}
            </span>
          </div>
          <div className="px-4 py-3.5 col-span-2 lg:col-span-1">
            <span className="text-xs text-zinc-500 block">Blocked SQL</span>
            <span className="text-xl font-semibold tracking-tight text-red-600 tabular-nums block mt-0.5">
              {data.summary.blocked_count}
            </span>
          </div>
        </div>
      )}

      {/* Master-Detail Waterfall */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-5 rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-100 flex items-center justify-between">
            <h2 className="text-[13.5px] font-semibold text-zinc-950">Recent Traces</h2>
            <span className="text-xs text-zinc-400 tabular-nums">{data?.traces.length || 0}</span>
          </div>

          <div className="divide-y divide-zinc-100 max-h-[560px] overflow-y-auto desk-scroll">
            {loading && !data ? (
              <div className="p-4 space-y-2.5 animate-pulse">
                <div className="h-12 bg-zinc-100 rounded-lg" />
                <div className="h-12 bg-zinc-100 rounded-lg" />
                <div className="h-12 bg-zinc-100 rounded-lg" />
              </div>
            ) : (
              data?.traces.map((tr) => {
                const selected = tr.trace_id === selectedTraceId;
                return (
                  <button
                    key={tr.trace_id}
                    type="button"
                    onClick={() => setSelectedTraceId(tr.trace_id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      selected ? "bg-zinc-100/90" : "hover:bg-zinc-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-[11px] font-medium text-zinc-900">
                        {tr.module}.{tr.operation}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          tr.status === "BLOCKED" || tr.status === "ERROR"
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {tr.status}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 truncate">{tr.query_preview}</p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                      <span className="font-mono">{tr.trace_id.slice(0, 12)}</span>
                      <span>{fmtMs(tr.total_latency_ms)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="xl:col-span-7 rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-[13.5px] font-semibold text-zinc-950">Span Waterfall</h2>
              {detail && (
                <p className="font-mono text-[11px] text-zinc-400 truncate mt-0.5">
                  {detail.trace_id}
                </p>
              )}
            </div>
            {detail && (
              <span className="text-xs font-semibold text-zinc-900 tabular-nums">
                {fmtMs(detail.total_latency_ms)}
              </span>
            )}
          </div>

          {detail ? (
            <div key={detail.trace_id} className="panel-enter p-5 space-y-5">
              <div>
                <div className="flex justify-between text-[10.5px] text-zinc-400 tabular-nums pb-2 border-b border-zinc-100">
                  <span>0 ms</span>
                  <span>{fmtMs(totalDuration * 0.25)}</span>
                  <span>{fmtMs(totalDuration * 0.5)}</span>
                  <span>{fmtMs(totalDuration * 0.75)}</span>
                  <span>{fmtMs(totalDuration)}</span>
                </div>

                <div className="relative py-3 space-y-2">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 grid grid-cols-4"
                  >
                    <div className="border-r border-dashed border-zinc-100" />
                    <div className="border-r border-dashed border-zinc-100" />
                    <div className="border-r border-dashed border-zinc-100" />
                    <div />
                  </div>

                  {detail.spans?.map((sp) => {
                    const leftPct = Math.min(92, (sp.start_offset_ms / totalDuration) * 100);
                    const widthPct = Math.max(
                      3,
                      Math.min(100 - leftPct, (sp.duration_ms / totalDuration) * 100)
                    );
                    const isActive = activeSpan?.span_id === sp.span_id;
                    const isRoot = !sp.parent_span_id;
                    const barHex = spanBarColor(sp.name, sp.status);

                    return (
                      <button
                        key={sp.span_id}
                        type="button"
                        onClick={() => setActiveSpan(sp)}
                        className={`relative z-10 w-full text-left rounded-lg px-2.5 py-2 transition-colors cursor-pointer ${
                          isActive ? "bg-zinc-100 ring-1 ring-zinc-200" : "hover:bg-zinc-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                          <span
                            className={`font-mono text-[11.5px] truncate ${
                              isRoot ? "font-semibold text-zinc-950" : "pl-3 text-zinc-600"
                            }`}
                          >
                            {isRoot ? sp.name : `└ ${sp.name}`}
                          </span>
                          <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                            {fmtMs(sp.duration_ms)}
                          </span>
                        </div>
                        <div className="relative h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
                          <div
                            className="bar-enter absolute top-0 bottom-0 rounded-full"
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              backgroundColor: barHex,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-3 border-t border-zinc-100 text-xs tabular-nums">
                <div>
                  <span className="text-zinc-400 block text-[11px]">Input tokens</span>
                  <span className="font-semibold text-zinc-900">{detail.input_tokens}</span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[11px]">Output tokens</span>
                  <span className="font-semibold text-zinc-900">{detail.output_tokens}</span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[11px]">Estimated cost</span>
                  <span className="font-semibold text-zinc-900">${detail.est_cost_usd.toFixed(6)}</span>
                </div>
              </div>

              {activeSpan && (
                <div className="rounded-lg border border-zinc-800 bg-code text-zinc-100 overflow-hidden">
                  <div className="px-3.5 py-2 bg-code-bar border-b border-zinc-800 flex items-center justify-between text-[11px] font-mono">
                    <span className="text-zinc-200">{activeSpan.name}</span>
                    <span className="text-zinc-500 tabular-nums">
                      +{fmtMs(activeSpan.start_offset_ms)} ({fmtMs(activeSpan.duration_ms)})
                    </span>
                  </div>
                  <pre className="p-3.5 font-mono text-[11.5px] leading-relaxed text-zinc-200 overflow-x-auto desk-scroll">
                    {JSON.stringify(activeSpan.attributes, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <div className="p-10 text-center text-xs text-zinc-400">
              Select a trace to inspect its spans.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
