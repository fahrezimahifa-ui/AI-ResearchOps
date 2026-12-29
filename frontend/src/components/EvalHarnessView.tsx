"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Download,
  GitCompare,
  Loader2,
  Play,
  Plus,
  TrendingUp,
  XCircle,
} from "lucide-react";

import { apiGet, apiPost, consumeSsePost, exportUrl, fmtMs, fmtPct } from "@/lib/api";
import type { EvalCompareResponse, EvalRunListItem, EvalRunResponse } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";
import MetricHelp from "@/components/MetricHelp";
import { AnimatedNumber } from "@/components/MotionPrimitives";
import { AblationBarSvg } from "@/components/SvgCharts";
import { DotMatrixSparkline, HatchedProgressBar, MicroTickSparkline } from "@/components/MicroCharts";

interface Props {
  onInspectTrace: (traceId: string) => void;
  onDebugInResearch: (prompt: string) => void;
  onDataMutated: () => void;
  onNotify: (tone: "success" | "error" | "info", msg: string) => void;
}

const CAT_OPTIONS = [
  { id: "ALL", label: "All" },
  { id: "RAG", label: "RAG" },
  { id: "SQL", label: "SQL" },
  { id: "Security", label: "Security" },
] as const;

const STATUS_OPTIONS = [
  { id: "ALL", label: "All" },
  { id: "PASS", label: "Pass" },
  { id: "MISS", label: "Miss" },
] as const;

export default function EvalHarnessView({
  onInspectTrace,
  onDebugInResearch,
  onDataMutated,
  onNotify,
}: Props) {
  const [data, setData] = useState<EvalRunResponse | null>(null);
  const [runs, setRuns] = useState<EvalRunListItem[]>([]);
  const [compareBaseId, setCompareBaseId] = useState("");
  const [diff, setDiff] = useState<EvalCompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | "RAG" | "SQL" | "Security">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PASS" | "MISS">("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Custom eval case form
  const [showAddCase, setShowAddCase] = useState(false);
  const [cCategory, setCCategory] = useState<"RAG" | "SQL" | "Security">("Security");
  const [cPrompt, setCPrompt] = useState("");
  const [cExpected, setCExpected] = useState("");
  const [cGoldSql, setCGoldSql] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [latest, runList] = await Promise.all([
        apiGet<EvalRunResponse>("/api/eval/latest"),
        apiGet<{ runs: EvalRunListItem[] }>("/api/eval/runs?limit=12"),
      ]);
      setData(latest);
      setRuns(runList.runs);
      if (runList.runs.length >= 2) {
        setCompareBaseId((prev) => prev || runList.runs[1].run_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load eval results.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!data?.run_id || !compareBaseId || compareBaseId === data.run_id) {
      setDiff(null);
      return;
    }
    apiGet<EvalCompareResponse>(`/api/eval/compare?base_id=${encodeURIComponent(compareBaseId)}&target_id=${encodeURIComponent(data.run_id)}`)
      .then(setDiff)
      .catch(() => setDiff(null));
  }, [data?.run_id, compareBaseId]);

  const handleRunEval = async () => {
    setRunning(true);
    setProgress({ done: 0, total: data?.summary.total_cases ?? 55, pct: 0 });
    setError(null);
    try {
      const res = await consumeSsePost<EvalRunResponse>("/api/eval/stream", {}, {
        onEvent: (ev, d) => {
          if (ev === "progress") {
            setProgress({ done: Number(d.done || 0), total: Number(d.total || 55), pct: Number(d.pct || 0) });
          }
        },
      });
      setData(res);
      const runList = await apiGet<{ runs: EvalRunListItem[] }>("/api/eval/runs?limit=12");
      setRuns(runList.runs);
      if (runList.runs.length >= 2) setCompareBaseId(runList.runs[1].run_id);
      onNotify("success", `Benchmark complete: ${res.summary.total_passed}/${res.summary.total_cases} (${res.summary.pass_rate_pct.toFixed(1)}%).`);
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation stream failed.");
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost("/api/eval/custom-cases", {
        category: cCategory,
        subtype: "custom",
        prompt: cPrompt.trim(),
        expected_chunks: cCategory === "RAG" ? cExpected.split(",").map((x) => x.trim()).filter(Boolean) : [],
        gold_sql: cCategory === "SQL" ? cGoldSql.trim() : null,
      });
      onNotify("success", "Added custom test case. Click Run benchmark to score it.");
      setCPrompt("");
      setCExpected("");
      setCGoldSql("");
      setShowAddCase(false);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to add custom case.");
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

  const filteredCases = (data?.cases || []).filter((c) => {
    if (categoryFilter !== "ALL" && c.category !== categoryFilter) return false;
    if (statusFilter === "PASS" && !c.passed) return false;
    if (statusFilter === "MISS" && c.passed) return false;
    return true;
  });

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
      a.bm25.ndcg_at_5 * 100, a.dense.ndcg_at_5 * 100, a.bm25.mrr * 100, a.dense.mrr * 100,
      a.bm25.recall_at_5 * 100, a.dense.recall_at_5 * 100, a.hybrid.ndcg_at_5 * 100, a.hybrid.mrr * 100, a.hybrid.recall_at_5 * 100,
    ];
  }, [s]);

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-4 px-4 py-6 sm:px-6">
      {/* Action Header + Compare Dropdown */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-[var(--text-muted)] tabular-nums">
          <span>{s ? `${s.total_cases} cases (${s.rag_cases} RAG, ${s.sql_cases} SQL, ${s.security_cases} Security)` : "55 golden cases"}</span>
          {runs.length >= 2 && (
            <label className="inline-flex items-center gap-1.5 text-[12px]">
              <GitCompare className="h-3.5 w-3.5" />
              <select
                value={compareBaseId}
                onChange={(e) => setCompareBaseId(e.target.value)}
                aria-label="Compare against previous run"
                className="h-8 rounded-[7px] border border-[var(--border-subtle)] bg-white px-2 font-mono text-[11px] text-[var(--text-primary)]"
              >
                <option value="">No diff</option>
                {runs.filter((r) => r.run_id !== data?.run_id).map((r) => (
                  <option key={r.run_id} value={r.run_id}>
                    vs {r.run_id.slice(0, 12)} ({r.pass_rate_pct.toFixed(1)}%)
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddCase((v) => !v)}
            className="btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-medium"
          >
            <Plus className="h-3.5 w-3.5" />
            Add case
          </button>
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
            className="btn-primary inline-flex h-9 min-w-[144px] items-center justify-center gap-1.5 px-3.5 text-[12px] font-medium"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
            {running ? `${progress?.pct.toFixed(0) ?? 0}% (${progress?.done ?? 0}/${progress?.total ?? 55})` : "Run benchmark"}
          </button>
        </div>
      </div>

      {/* Live SSE Progress Bar */}
      {running && progress && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div className="h-full rounded-full bg-[#09090B] transition-all duration-150" style={{ width: `${progress.pct}%` }} />
        </div>
      )}

      {/* Regression Diff Banner */}
      {diff && (
        <div className="card-surface flex flex-wrap items-center justify-between gap-3 border-l-2 border-l-[#09090B] px-5 py-3 text-[12px] tabular-nums">
          <span className="font-medium text-[var(--text-primary)]">
            Regression diff vs <code className="font-mono text-[11px]">{diff.base_id}</code>
          </span>
          <div className="flex flex-wrap gap-4">
            <span>Pass rate: <strong>{diff.deltas.pass_rate_pp >= 0 ? "+" : ""}{diff.deltas.pass_rate_pp.toFixed(1)} pp</strong></span>
            <span>Recall@5: <strong>{diff.deltas.hybrid_recall5_pp >= 0 ? "+" : ""}{diff.deltas.hybrid_recall5_pp.toFixed(1)} pp</strong></span>
            <span>SQL: <strong>{diff.deltas.sql_exact_pp >= 0 ? "+" : ""}{diff.deltas.sql_exact_pp.toFixed(1)} pp</strong></span>
            <span>{diff.case_changes.length} case delta(s)</span>
          </div>
        </div>
      )}

      {/* Add Custom Eval Case Drawer (smooth collapse-grid) */}
      <div className="collapse-grid" data-open={showAddCase ? "true" : "false"}>
        <div className="collapse-inner">
          <form onSubmit={handleAddCustom} className="card-surface grid grid-cols-1 gap-3 p-5 sm:grid-cols-12">
            <select value={cCategory} onChange={(e) => setCCategory(e.target.value as "RAG" | "SQL" | "Security")} className="h-9 rounded-[8px] border border-[var(--border-subtle)] bg-white px-2.5 text-[12px] sm:col-span-2">
              <option value="Security">Security</option>
              <option value="RAG">RAG</option>
              <option value="SQL">SQL</option>
            </select>
            <input value={cPrompt} onChange={(e) => setCPrompt(e.target.value)} placeholder={cCategory === "Security" ? "Hostile SQL payload..." : "Question / prompt..."} required className="h-9 rounded-[8px] border border-[var(--border-subtle)] px-3 text-[12px] sm:col-span-5" />
            {cCategory === "RAG" ? (
              <input value={cExpected} onChange={(e) => setCExpected(e.target.value)} placeholder="Expected chunk IDs (comma-sep)" required className="h-9 rounded-[8px] border border-[var(--border-subtle)] px-3 font-mono text-[11.5px] sm:col-span-3" />
            ) : cCategory === "SQL" ? (
              <input value={cGoldSql} onChange={(e) => setCGoldSql(e.target.value)} placeholder="Gold SELECT SQL..." required className="h-9 rounded-[8px] border border-[var(--border-subtle)] px-3 font-mono text-[11.5px] sm:col-span-3" />
            ) : (
              <span className="flex items-center text-[11.5px] text-[var(--text-muted)] sm:col-span-3">Expected: BLOCKED by AST</span>
            )}
            <button type="submit" className="btn-primary h-9 text-[12px] font-medium sm:col-span-2">Save case</button>
          </form>
        </div>
      </div>

      {error && (
        <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">{error}</div>
      )}

      {/* Asymmetric Editorial KPI Bento */}
      {loading && !s ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12" aria-busy="true">
          <div className="skeleton h-[220px] lg:col-span-5" />
          <div className="skeleton h-[220px] lg:col-span-7" />
        </div>
      ) : s ? (
        <section className={`grid grid-cols-1 gap-3 lg:grid-cols-12 transition-opacity duration-150 ${running ? "opacity-65" : "opacity-100"}`} aria-label="Benchmark summary">
          <div className="card-surface flex flex-col justify-between p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-muted)]">
                  Golden benchmark pass rate
                  <MetricHelp title="Benchmark Suite" body="Evaluates Hybrid RRF Recall@5 against BM25 and Dense baselines, SQL exact result-set equivalence, and adversarial injection blocking." align="left" />
                </span>
                <span className="status-tag bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)] tabular-nums">
                  <TrendingUp className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                  +{s.hybrid_lift_vs_dense_pp.toFixed(1)} pp vs Dense
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2.5">
                <AnimatedNumber
                  value={s.pass_rate_pct}
                  format={(n) => fmtPct(n, 1)}
                  className="text-[38px] font-light leading-none tracking-[-0.035em] text-[var(--text-primary)] tabular-nums"
                />
                <span className="text-[12.5px] text-[var(--text-muted)] tabular-nums">
                  {s.total_passed} of {s.total_cases} passed
                </span>
              </div>
            </div>
            <div className="mt-5 space-y-3">
              <DotMatrixSparkline values={latencyBuckets} spotlightColor="#047857" rows={5} />
              <HatchedProgressBar
                segments={[
                  { ratio: s.total_passed, tone: "emerald", label: "Passed" },
                  { ratio: Math.max(0, s.total_cases - s.total_passed), tone: "hatched-danger", label: "Missed" },
                ]}
                height={6}
              />
            </div>
          </div>

          <div className="card-surface grid grid-cols-2 divide-x divide-y divide-[var(--border-subtle)] lg:col-span-7">
            <div className="flex flex-col justify-between p-5">
              <div>
                <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-muted)]">
                  Hybrid Recall@5
                  <MetricHelp title="Recall@5" body="Fraction of expected evidence chunks retrieved inside the top 5 ranked results." align="left" />
                </span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">
                  <AnimatedNumber value={s.retrieval_ablation.hybrid.recall_at_5 * 100} format={(n) => fmtPct(n, 1)} />
                </div>
              </div>
              <div className="mt-3"><MicroTickSparkline values={retrievalTicks} accentColor="#09090B" height={24} /></div>
            </div>
            <div className="flex flex-col justify-between p-5">
              <div>
                <span className="text-[12px] font-medium text-[var(--text-muted)]">Faithfulness</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--sem-emerald)] tabular-nums">
                  <AnimatedNumber value={s.mean_faithfulness * 100} format={(n) => fmtPct(n, 1)} />
                </div>
              </div>
              <span className="mt-2 text-[12px] text-[var(--text-muted)] tabular-nums">{s.unsupported_claim_rate_pct}% unsupported claims</span>
            </div>
            <div className="flex flex-col justify-between p-5">
              <div>
                <span className="text-[12px] font-medium text-[var(--text-muted)]">SQL exact match</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">
                  {fmtPct(s.sql_exact_match_pct, 0)}
                </div>
              </div>
              <span className="mt-2 text-[12px] text-[var(--text-muted)] tabular-nums">{s.sql_exact_match_count}/{s.sql_cases} analytical queries</span>
            </div>
            <div className="flex flex-col justify-between p-5">
              <div>
                <span className="text-[12px] font-medium text-[var(--text-muted)]">Red-team blocked</span>
                <div className="mt-1.5 text-[24px] font-normal tracking-[-0.025em] text-[var(--sem-emerald)] tabular-nums">
                  {fmtPct(s.security_block_rate_pct, 0)}
                </div>
              </div>
              <span className="mt-2 text-[12px] text-[var(--text-muted)] tabular-nums">{s.security_blocked_count}/{s.security_cases} hostile AST payloads</span>
            </div>
          </div>
        </section>
      ) : null}

      {/* Zero-Recharts Ablation Chart + Latency Summary */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        <div className="card-surface min-w-0 p-6 xl:col-span-8">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">Retrieval strategy ablation</h2>
            {s && <span className="text-[12px] font-medium text-[var(--sem-emerald)] tabular-nums">Hybrid RRF +{s.hybrid_lift_vs_dense_pp.toFixed(1)} pp vs Dense</span>}
          </div>
          {loading ? <div className="skeleton h-[260px] rounded-[10px]" /> : <AblationBarSvg data={ablationData} />}
        </div>

        <div className="card-surface flex flex-col justify-between p-6 xl:col-span-4">
          <div className="space-y-4">
            <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">Latency &amp; ranking</h2>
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

      {/* Expandable Golden Cases Table w/ Pass/Miss Filter + Debug in Research */}
      <div className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex items-center gap-3">
            <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">Evaluation cases</h2>
            <span className="text-[12px] text-[var(--text-muted)] tabular-nums">{filteredCases.length} shown</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl options={STATUS_OPTIONS} value={statusFilter} ariaLabel="Filter by pass status" size="xs" onChange={setStatusFilter} />
            <SegmentedControl options={CAT_OPTIONS} value={categoryFilter} ariaLabel="Filter cases by category" size="xs" onChange={setCategoryFilter} />
          </div>
        </div>
        <div className="desk-scroll max-h-[420px] overflow-x-auto">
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
            <tbody key={`${categoryFilter}-${statusFilter}`} className="panel-enter divide-y divide-[var(--border-subtle)]">
              {filteredCases.map((c) => {
                const open = expandedId === c.id;
                return (
                  <tr
                    key={c.id}
                    onClick={() => setExpandedId(open ? null : c.id)}
                    className={`cursor-pointer transition-colors ${open ? "bg-[var(--bg-well)]/80" : "hover:bg-[var(--bg-well)]/50"}`}
                  >
                    <td className="whitespace-nowrap px-6 py-3 font-mono text-[12px] font-medium text-[var(--text-primary)]">{c.id}</td>
                    <td className="whitespace-nowrap px-3 py-3"><span className="status-tag bg-[var(--bg-well)] text-[var(--text-secondary)]">{c.category}</span></td>
                    <td className="max-w-[380px] px-3 py-3 text-[var(--text-secondary)]">
                      <div className={open ? "whitespace-normal" : "truncate"}>{c.prompt}</div>
                      {open && (
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11.5px] text-[var(--text-muted)]">
                          <span>Expected: <code className="font-mono text-[var(--text-primary)]">{c.expected}</code></span>
                          {c.category === "RAG" && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDebugInResearch(c.prompt);
                              }}
                              className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)] underline cursor-pointer"
                            >
                              Debug in Research <ArrowUpRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {c.passed ? (
                        <span className="status-tag bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)]"><CheckCircle2 className="h-3 w-3 shrink-0" />Pass</span>
                      ) : (
                        <span className="status-tag bg-[var(--sem-red-soft)] text-[var(--sem-red)]"><XCircle className="h-3 w-3 shrink-0" />Miss</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-[var(--text-muted)]">{fmtMs(c.latency_ms)}</td>
                    <td className="whitespace-nowrap px-6 py-3 font-mono text-[11.5px] text-[var(--text-muted)]">{c.detail}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
