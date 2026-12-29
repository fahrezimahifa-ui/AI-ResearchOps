"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, RefreshCw, ShieldAlert } from "lucide-react";

import { apiGet, downloadTextFile, exportUrl, fmtMs, fmtPct } from "@/lib/api";
import type { TraceRun, TraceSpan, TracesListResponse } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";
import MetricHelp from "@/components/MetricHelp";
import { AnimatedNumber } from "@/components/MotionPrimitives";
import { HatchedProgressBar, MicroTickSparkline } from "@/components/MicroCharts";

interface Props {
  initialTraceId: string | null;
  onNotify?: (tone: "success" | "error" | "info", msg: string) => void;
}

const MODULE_OPTIONS = [
  { id: "ALL", label: "All" },
  { id: "rag", label: "RAG" },
  { id: "sql", label: "SQL" },
  { id: "eval", label: "Eval" },
  { id: "quant", label: "Quant" },
] as const;

const INSPECTOR_TABS = [
  { id: "span", label: "Span attrs" },
  { id: "payload", label: "Full I/O" },
] as const;

function spanBarColor(name: string, status: string): string {
  if (status === "BLOCKED" || status === "ERROR") return "#BE123C";
  if (name.includes("retrieval")) return "#09090B";
  if (name.includes("ast") || name.includes("guard")) return "#1D4ED8";
  if (name.includes("synthesis") || name.includes("judge")) return "#047857";
  if (name.includes("sql") || name.includes("exec")) return "#B45309";
  return "#64748B";
}

export default function TraceWaterfallView({ initialTraceId, onNotify }: Props) {
  const [data, setData] = useState<TracesListResponse | null>(null);
  const [moduleFilter, setModuleFilter] = useState<"ALL" | "rag" | "sql" | "eval" | "quant">("ALL");
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(initialTraceId);
  const [detail, setDetail] = useState<TraceRun | null>(null);
  const [activeSpan, setActiveSpan] = useState<TraceSpan | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"span" | "payload">("span");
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
        if (initialTraceId && res.traces.some((t) => t.trace_id === initialTraceId)) return initialTraceId;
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
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedTraceId) return;
    apiGet<TraceRun>(`/api/traces/${selectedTraceId}`)
      .then((res) => {
        setDetail(res);
        const childSpans = (res.spans || []).filter((s) => s.parent_span_id !== null);
        const richest =
          childSpans.reduce<TraceSpan | null>((best, cur) => (!best || cur.duration_ms > best.duration_ms ? cur : best), null) ||
          res.spans?.[0] ||
          null;
        setActiveSpan(richest);
      })
      .catch(() => {});
  }, [selectedTraceId]);

  const handleExportOtlp = async () => {
    if (!detail) return;
    try {
      const otlp = await apiGet<Record<string, unknown>>(`/api/traces/${encodeURIComponent(detail.trace_id)}/otlp`);
      downloadTextFile(`otlp-${detail.trace_id.slice(0, 10)}.json`, JSON.stringify(otlp, null, 2), "application/json");
      onNotify?.("success", `Exported OpenTelemetry OTLP JSON for ${detail.trace_id.slice(0, 10)}.`);
    } catch (err) {
      onNotify?.("error", err instanceof Error ? err.message : "OTLP export failed.");
    }
  };

  const totalDuration = Math.max(detail?.total_latency_ms || 1, 0.5);
  const latencyTicks = useMemo(() => {
    const traces = data?.traces || [];
    if (traces.length === 0) return [10, 20, 15, 30];
    return [...traces].slice(0, 18).reverse().map((t) => Math.max(0.5, t.total_latency_ms));
  }, [data]);
  const okTraces = data ? Math.max(0, data.summary.total_traces - data.summary.blocked_count) : 0;

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl options={MODULE_OPTIONS} value={moduleFilter} ariaLabel="Filter traces by module" size="xs" onChange={setModuleFilter} />
        <div className="flex flex-wrap items-center gap-2">
          {detail && (
            <button type="button" onClick={() => void handleExportOtlp()} className="btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-medium">
              <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
              OTLP JSON
            </button>
          )}
          <a href={exportUrl("traces")} className="btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-medium">
            <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
            CSV
          </a>
          <button type="button" onClick={() => void loadList()} className="btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-medium">
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.7} />
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">{error}</div>}

      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12" aria-busy="true">
          <div className="skeleton h-[154px] lg:col-span-5" />
          <div className="skeleton h-[154px] lg:col-span-7" />
        </div>
      ) : data ? (
        <section className="grid grid-cols-1 gap-3 lg:grid-cols-12" aria-label="Telemetry overview">
          <div className="card-surface flex flex-col justify-between p-6 lg:col-span-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]">
                  Median trace latency (p50)
                  <MetricHelp title="Bounded SQL Telemetry" body="Aggregated via SQL COUNT/AVG/SUM with p50/p95 sampled from the latest 200 traces so memory stays O(1) as trace volume grows." align="left" />
                </span>
                <div className="mt-1.5 flex items-baseline gap-2.5">
                  <AnimatedNumber
                    value={data.summary.p50_latency_ms}
                    format={(n) => fmtMs(n)}
                    className="text-[34px] font-light leading-none tracking-[-0.03em] text-[var(--text-primary)] tabular-nums"
                  />
                  <span className="text-[12px] text-[var(--text-muted)] tabular-nums">p95 {fmtMs(data.summary.p95_latency_ms)}</span>
                </div>
              </div>
              <span className="status-tag bg-[var(--bg-well)] text-[var(--text-secondary)] tabular-nums">{data.summary.total_traces} traces</span>
            </div>
            <div className="mt-4"><MicroTickSparkline values={latencyTicks} accentColor="#09090B" height={28} /></div>
          </div>

          <div className="card-surface flex flex-col justify-between lg:col-span-7">
            <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="p-5">
                <span className="text-[12px] font-medium text-[var(--text-muted)]">Avg faithfulness</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--sem-emerald)] tabular-nums">
                  {fmtPct(data.summary.avg_faithfulness * 100, 1)}
                </div>
                <div className="mt-1 text-[11.5px] text-[var(--text-muted)]">Claim-verified RAG</div>
              </div>
              <div className="p-5">
                <span className="text-[12px] font-medium text-[var(--text-muted)]">Allowed runs</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">{okTraces}</div>
                <div className="mt-1 text-[11.5px] text-[var(--text-muted)]">Completed spans</div>
              </div>
              <div className="p-5">
                <span className="text-[12px] font-medium text-[var(--text-muted)]">Blocked SQL</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--sem-red)] tabular-nums">{data.summary.blocked_count}</div>
                <div className="mt-1 text-[11.5px] text-[var(--text-muted)]">Rejected by AST</div>
              </div>
            </div>
            <div className="border-t border-[var(--border-subtle)] px-5 py-3.5">
              <HatchedProgressBar
                segments={[
                  { ratio: Math.max(1, okTraces), tone: "emerald", label: "Completed traces" },
                  { ratio: Math.max(0.5, data.summary.blocked_count), tone: "hatched-danger", label: "Blocked hostile SQL" },
                ]}
                height={6}
              />
            </div>
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-12">
        <section className="card-surface overflow-hidden xl:col-span-5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
            <h2 className="text-[14.5px] font-medium text-[var(--text-primary)]">Recent traces</h2>
            <span className="text-[12px] tabular-nums text-[var(--text-muted)]">{data?.traces.length || 0}</span>
          </div>
          <div key={moduleFilter} className="panel-enter desk-scroll max-h-[560px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
            {loading && !data ? (
              <div className="space-y-2.5 p-4" aria-busy="true">
                <div className="skeleton h-14 rounded-[10px]" />
                <div className="skeleton h-14 rounded-[10px]" />
              </div>
            ) : (
              data?.traces.map((tr) => {
                const selected = tr.trace_id === selectedTraceId;
                const blocked = tr.status === "BLOCKED" || tr.status === "ERROR";
                return (
                  <button
                    key={tr.trace_id}
                    type="button"
                    onClick={() => setSelectedTraceId(tr.trace_id)}
                    className={`tap-press w-full px-5 py-3.5 text-left cursor-pointer ${selected ? "bg-[var(--bg-well)]" : "hover:bg-[var(--bg-well)]/50"}`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11.5px] font-medium text-[var(--text-primary)]">{tr.module}.{tr.operation}</span>
                      <span className={`status-tag ${blocked ? "bg-[var(--sem-red-soft)] text-[var(--sem-red)]" : "bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)]"}`}>
                        {blocked ? <ShieldAlert className="h-3 w-3 shrink-0" /> : <CheckCircle2 className="h-3 w-3 shrink-0" />}
                        {tr.status}
                      </span>
                    </div>
                    <p className="truncate text-[12.5px] text-[var(--text-secondary)]">{tr.query_preview}</p>
                    <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-[var(--text-muted)]">
                      <span className="font-mono">{tr.trace_id.slice(0, 12)}</span>
                      <span>{fmtMs(tr.total_latency_ms)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="card-surface overflow-hidden xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-6 py-4">
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-medium text-[var(--text-primary)]">Span waterfall</h2>
              {detail && <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-muted)]">{detail.trace_id}</p>}
            </div>
            {detail && <span className="text-[13px] font-medium tabular-nums text-[var(--text-primary)]">{fmtMs(detail.total_latency_ms)}</span>}
          </div>

          {detail ? (
            <div key={detail.trace_id} className="panel-enter space-y-5 p-6">
              <div>
                <div className="flex justify-between border-b border-[var(--border-subtle)] pb-2 text-[11px] tabular-nums text-[var(--text-muted)]">
                  <span>0 ms</span>
                  <span>{fmtMs(totalDuration * 0.25)}</span>
                  <span>{fmtMs(totalDuration * 0.5)}</span>
                  <span>{fmtMs(totalDuration * 0.75)}</span>
                  <span>{fmtMs(totalDuration)}</span>
                </div>
                <div className="relative space-y-2 py-3">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-4">
                    <div className="border-r border-dashed border-[var(--border-subtle)]" />
                    <div className="border-r border-dashed border-[var(--border-subtle)]" />
                    <div className="border-r border-dashed border-[var(--border-subtle)]" />
                    <div />
                  </div>
                  {detail.spans?.map((sp, spIdx) => {
                    const leftPct = Math.min(92, (sp.start_offset_ms / totalDuration) * 100);
                    const widthPct = Math.max(3, Math.min(100 - leftPct, (sp.duration_ms / totalDuration) * 100));
                    const isActive = activeSpan?.span_id === sp.span_id;
                    const isRoot = !sp.parent_span_id;
                    return (
                      <button
                        key={sp.span_id}
                        type="button"
                        onClick={() => {
                          setActiveSpan(sp);
                          setInspectorTab("span");
                        }}
                        className={`tap-press relative z-10 w-full rounded-[8px] px-3 py-2 text-left cursor-pointer ${isActive ? "bg-[var(--bg-well)] ring-1 ring-black/[0.08]" : "hover:bg-[var(--bg-well)]/60"}`}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2 text-[12px]">
                          <span className={`truncate font-mono text-[11.5px] ${isRoot ? "font-medium text-[var(--text-primary)]" : "pl-3 text-[var(--text-secondary)]"}`}>
                            {isRoot ? sp.name : `└ ${sp.name}`}
                          </span>
                          <span className="shrink-0 text-[11.5px] tabular-nums text-[var(--text-muted)]">{fmtMs(sp.duration_ms)}</span>
                        </div>
                        <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="bar-enter absolute top-0 bottom-0 rounded-full"
                            style={{
                              ["--i" as string]: spIdx,
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              backgroundColor: spanBarColor(sp.name, sp.status),
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 border-t border-[var(--border-subtle)] pt-4 text-[12.5px] tabular-nums">
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">Input tokens</span>
                  <span className="mt-0.5 block font-medium text-[var(--text-primary)]">{detail.input_tokens}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">Output tokens</span>
                  <span className="mt-0.5 block font-medium text-[var(--text-primary)]">{detail.output_tokens}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">Estimated cost</span>
                  <span className="mt-0.5 block font-medium text-[var(--text-primary)]">${detail.est_cost_usd.toFixed(6)}</span>
                </div>
              </div>

              <div className="space-y-2.5">
                <SegmentedControl options={INSPECTOR_TABS} value={inspectorTab} onChange={setInspectorTab} ariaLabel="Inspector payload view" size="xs" />
                {inspectorTab === "span" && activeSpan ? (
                  <div key={activeSpan.span_id} className="panel-enter overflow-hidden rounded-[10px] border border-zinc-800 bg-[var(--bg-code)] text-zinc-100">
                    <div className="flex items-center justify-between border-b border-zinc-800 bg-[var(--bg-code-bar)] px-4 py-2 font-mono text-[11px]">
                      <span className="text-zinc-200">{activeSpan.name}</span>
                      <span className="tabular-nums text-zinc-400">+{fmtMs(activeSpan.start_offset_ms)} ({fmtMs(activeSpan.duration_ms)})</span>
                    </div>
                    <pre className="desk-scroll overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-zinc-200">
                      {JSON.stringify(activeSpan.attributes, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-[10px] border border-zinc-800 bg-[var(--bg-code)] text-zinc-100">
                    <div className="border-b border-zinc-800 bg-[var(--bg-code-bar)] px-4 py-2 font-mono text-[11px] text-zinc-300">
                      Trace full I/O payload
                    </div>
                    <pre className="desk-scroll max-h-[260px] overflow-auto p-4 font-mono text-[11.5px] leading-relaxed text-zinc-200">
                      {detail.payload
                        ? JSON.stringify(detail.payload, null, 2)
                        : JSON.stringify({ note: "Historical pre-v2 trace without captured I/O payload.", query_preview: detail.query_preview }, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-10 text-center text-[12.5px] text-[var(--text-muted)]">Select a trace to inspect its spans.</div>
          )}
        </section>
      </div>
    </div>
  );
}
