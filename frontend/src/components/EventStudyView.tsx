"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, CheckCircle2, Download, FileSearch, Info, Loader2, Minus, TrendingDown, TrendingUp, X } from "lucide-react";

import { apiGet, exportUrl, fmtPct } from "@/lib/api";
import type { EventStudyResponse } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";
import MetricHelp from "@/components/MetricHelp";
import { AnimatedNumber } from "@/components/MotionPrimitives";
import { CarDriftSvg, ScatterOlsSvg } from "@/components/SvgCharts";
import { DotMatrixSparkline } from "@/components/MicroCharts";

interface Props {
  onOpenInRag: (ticker: string) => void;
}

interface ProseResponse {
  filing_id: string;
  ticker: string;
  fiscal_period: string;
  title: string;
  sentiment_polarity: number;
  uncertainty_index: number;
  pos_word_count: number;
  neg_word_count: number;
  unc_word_count: number;
  sections: {
    chunk_id: string;
    section: string;
    page_number: number;
    tokens: { text: string; tone: "pos" | "neg" | "unc" | "neu" }[];
  }[];
}

const MARKET_OPTIONS = [
  { id: "ALL", label: "All" },
  { id: "US", label: "US" },
  { id: "IDX", label: "IDX" },
] as const;

const WINDOW_OPTIONS = [
  { id: "5d", label: "5D" },
  { id: "10d", label: "10D" },
  { id: "20d", label: "20D" },
] as const;

export default function EventStudyView({ onOpenInRag }: Props) {
  const [market, setMarket] = useState<"ALL" | "US" | "IDX">("ALL");
  const [windowLen, setWindowLen] = useState<"5d" | "10d" | "20d">("5d");
  const [data, setData] = useState<EventStudyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Lexicon-highlighted prose drawer state
  const [proseFilingId, setProseFilingId] = useState<string | null>(null);
  const [proseData, setProseData] = useState<ProseResponse | null>(null);
  const [proseLoading, setProseLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    apiGet<EventStudyResponse>(`/api/event-study?market=${market}&window=${windowLen}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load event study."))
      .finally(() => setLoading(false));
  }, [market, windowLen]);

  useEffect(() => {
    if (!proseFilingId) return;
    setProseLoading(true);
    apiGet<ProseResponse>(`/api/event-study/filing/${encodeURIComponent(proseFilingId)}/prose`)
      .then(setProseData)
      .catch(() => setProseData(null))
      .finally(() => setProseLoading(false));
  }, [proseFilingId]);

  const carDistribution = useMemo(() => {
    const list = data?.filings || [];
    if (list.length === 0) return [1, 2, 3, 4];
    const sorted = [...list].sort((a, b) => a.sentiment_polarity - b.sentiment_polarity);
    const minVal = Math.min(...sorted.map((f) => f.active_car_pct), 0);
    return sorted.slice(0, 18).map((f) => Math.max(0.5, f.active_car_pct - minVal + 0.8));
  }, [data]);

  const st = data?.stats;

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl options={MARKET_OPTIONS} value={market} ariaLabel="Market filter" size="xs" onChange={setMarket} />
          <SegmentedControl options={WINDOW_OPTIONS} value={windowLen} ariaLabel="CAR window" size="xs" onChange={setWindowLen} />
        </div>
        <a
          href={exportUrl("event_study", { market, window: windowLen })}
          className="btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-medium"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
          Export {market} {windowLen.toUpperCase()} CSV
        </a>
      </div>

      {/* Honest Methodology Disclosure */}
      <div className="flex items-start gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-white px-4 py-2.5 text-[12px] text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        <span>
          {data?.benchmark_disclosure ||
            "Tone polarity is scored directly from filing text via the Loughran-McDonald lexicon; CAR returns represent deterministic benchmark trajectories (not live exchange prices)."}
        </span>
      </div>

      {error && <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">{error}</div>}

      {loading && !st ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12" aria-busy="true">
          <div className="skeleton h-[170px] lg:col-span-5" />
          <div className="skeleton h-[170px] lg:col-span-7" />
        </div>
      ) : st ? (
        <section className={`grid grid-cols-1 gap-3 lg:grid-cols-12 transition-opacity duration-150 ${loading ? "opacity-65" : "opacity-100"}`} aria-label="Event study statistics">
          <div className="card-surface flex flex-col justify-between p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-muted)]">
                  Long-short tercile spread ({windowLen.toUpperCase()})
                  <MetricHelp title="Tercile Spread & Welch t-Test" body="Mean abnormal return difference between the highest-tone tercile and lowest-tone tercile of filings, tested for significance using unequal-variance Welch t-test." align="left" />
                </span>
                <span className="status-tag bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)] tabular-nums">
                  <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                  p {st.welch_p_value < 0.001 ? "< 0.001" : st.welch_p_value.toFixed(3)}
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2.5">
                <AnimatedNumber
                  value={st.long_short_spread_pct}
                  format={(n) => fmtPct(n, 2, true)}
                  className={`text-[38px] font-light leading-none tracking-[-0.035em] tabular-nums ${st.long_short_spread_pct >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"}`}
                />
                <span className="text-[12px] text-[var(--text-muted)]">Top vs Bottom tone</span>
              </div>
            </div>
            <div className="mt-4"><DotMatrixSparkline values={carDistribution} spotlightColor="#047857" rows={5} /></div>
          </div>

          <div className="card-surface grid grid-cols-2 divide-x divide-y divide-[var(--border-subtle)] lg:col-span-7">
            <div className="p-5">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">Pearson r</span>
              <div className="mt-1.5 flex items-baseline gap-2">
                <AnimatedNumber value={st.pearson_r} format={(n) => n.toFixed(3)} className="text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums" />
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">p {st.pearson_p < 0.001 ? "< 0.001" : st.pearson_p.toFixed(3)}</span>
              </div>
            </div>
            <div className="p-5">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">Spearman ρ</span>
              <div className="mt-1.5 flex items-baseline gap-2">
                <AnimatedNumber value={st.spearman_rho} format={(n) => n.toFixed(3)} className="text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums" />
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">p {st.spearman_p < 0.001 ? "< 0.001" : st.spearman_p.toFixed(3)}</span>
              </div>
            </div>
            <div className="p-5">
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-muted)]">
                OLS R²
                <MetricHelp title="OLS R-Squared" body="Share of cross-sectional variance in benchmark CAR explained by filing tone polarity." align="left" />
              </span>
              <div className="mt-1.5 flex items-baseline gap-2">
                <AnimatedNumber value={st.r_squared} format={(n) => n.toFixed(3)} className="text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums" />
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">t = {st.ols_t_stat.toFixed(2)}</span>
              </div>
            </div>
            <div className="p-5">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">Welch t-test</span>
              <div className="mt-1.5 flex items-baseline gap-2">
                <AnimatedNumber value={st.welch_t_stat} format={(n) => n.toFixed(2)} className="text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums" />
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">{data?.n_filings || 0} filings</span>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Zero-Recharts Crisp Inline SVG Plots */}
      <div className={`grid grid-cols-1 gap-3 xl:grid-cols-2 transition-opacity duration-150 ${loading ? "opacity-65" : "opacity-100"}`}>
        <div className="card-surface min-w-0 p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Tone polarity vs {windowLen.toUpperCase()} abnormal return
            </h2>
            {st && (
              <span className="rounded-[6px] bg-[var(--bg-well)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                y = {st.ols_alpha.toFixed(2)} + {st.ols_beta.toFixed(2)}x
              </span>
            )}
          </div>
          {loading ? <div className="skeleton h-[264px] rounded-[10px]" /> : <ScatterOlsSvg points={data?.filings || []} olsLine={data?.ols_line || []} />}
        </div>

        <div className="card-surface min-w-0 p-6">
          <h2 className="mb-3 text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
            Post-filing CAR drift (t-1 to t+20)
          </h2>
          {loading ? <div className="skeleton h-[264px] rounded-[10px]" /> : <CarDriftSvg data={data?.trajectory || []} />}
        </div>
      </div>

      {/* Filings Table w/ Lexicon Prose Highlight Trigger */}
      <div className="card-surface overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">Filings corpus</h2>
          <span className="text-[12px] tabular-nums text-[var(--text-muted)]">{data?.n_filings || 0} filings</span>
        </div>
        <div className="desk-scroll max-h-[380px] overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[12.5px]">
            <thead className="sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-[var(--bg-well)]/95 text-[11.5px] font-medium text-[var(--text-muted)] backdrop-blur-xs">
              <tr>
                <th className="px-6 py-3">Filing</th>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Tercile</th>
                <th className="px-3 py-3 text-right">Polarity</th>
                <th className="px-3 py-3 text-right">Uncertainty</th>
                <th className="px-3 py-3 text-right">5D CAR</th>
                <th className="px-3 py-3 text-right">20D CAR</th>
                <th className="px-6 py-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody key={`${market}-${windowLen}`} className="panel-enter divide-y divide-[var(--border-subtle)] tabular-nums">
              {data?.filings.map((f) => (
                <tr key={f.filing_id} className="interactive-row hover:bg-[var(--bg-well)]/50">
                  <td className="whitespace-nowrap px-6 py-3">
                    <span className="font-mono font-medium text-[var(--text-primary)]">{f.ticker}</span>{" "}
                    <span className="text-[var(--text-muted)]">{f.fiscal_period}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-[var(--text-muted)]">{f.filing_date}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className={`status-tag ${f.tercile === "Top Tone" ? "bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)]" : f.tercile === "Bottom Tone" ? "bg-[var(--sem-red-soft)] text-[var(--sem-red)]" : "bg-[var(--bg-well)] text-[var(--text-secondary)]"}`}>
                      {f.tercile === "Top Tone" ? <TrendingUp className="h-3 w-3 shrink-0" /> : f.tercile === "Bottom Tone" ? <TrendingDown className="h-3 w-3 shrink-0" /> : <Minus className="h-3 w-3 shrink-0" />}
                      {f.tercile}
                    </span>
                  </td>
                  <td className={`px-3 py-3 text-right font-medium ${f.sentiment_polarity >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"}`}>
                    {f.sentiment_polarity >= 0 ? "+" : ""}{f.sentiment_polarity.toFixed(3)}
                  </td>
                  <td className="px-3 py-3 text-right text-[var(--text-muted)]">{f.uncertainty_index.toFixed(2)}%</td>
                  <td className={`px-3 py-3 text-right font-medium ${f.car_5d_pct >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"}`}>{fmtPct(f.car_5d_pct, 2, true)}</td>
                  <td className={`px-3 py-3 text-right font-medium ${f.car_20d_pct >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"}`}>{fmtPct(f.car_20d_pct, 2, true)}</td>
                  <td className="whitespace-nowrap px-6 py-3 text-right">
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setProseFilingId(f.filing_id)}
                        className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <FileSearch className="h-3.5 w-3.5" /> Tone
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInRag(f.ticker)}
                        className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:underline cursor-pointer"
                      >
                        RAG <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lexicon-Highlighted Prose Slide-Over Drawer */}
      {proseFilingId && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Lexicon tone highlights">
          <div className="backdrop-enter fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={() => setProseFilingId(null)} />
          <aside className="drawer-enter-right relative z-10 flex h-full w-full max-w-[560px] flex-col border-l border-[var(--border-subtle)] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
              <div>
                <h2 className="text-[14.5px] font-medium text-[var(--text-primary)]">
                  {proseData ? `${proseData.ticker} ${proseData.fiscal_period} — LM tone` : "Lexicon highlights"}
                </h2>
                {proseData && (
                  <p className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                    +{proseData.pos_word_count} positive, -{proseData.neg_word_count} negative, {proseData.unc_word_count} uncertainty words
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setProseFilingId(null)} aria-label="Close prose drawer" className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[var(--text-muted)] hover:bg-[var(--bg-well)] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-well)] px-6 py-2 text-[11px]">
              <span className="rounded-[4px] bg-emerald-100 px-1.5 py-0.5 text-emerald-800">Positive</span>
              <span className="rounded-[4px] bg-rose-100 px-1.5 py-0.5 text-rose-800">Negative</span>
              <span className="rounded-[4px] bg-amber-100 px-1.5 py-0.5 text-amber-800">Uncertainty</span>
            </div>
            <div className="desk-scroll flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {proseLoading ? (
                <div className="flex items-center gap-2 text-[13px] text-[var(--text-muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Scoring tokens...</div>
              ) : proseData ? (
                proseData.sections.map((s) => (
                  <article key={s.chunk_id} className="rounded-[10px] border border-[var(--border-subtle)] p-4">
                    <div className="mb-2 flex items-center justify-between text-[11.5px]">
                      <span className="font-medium text-[var(--text-primary)]">{s.section}</span>
                      <span className="font-mono text-[var(--text-muted)]">p.{s.page_number}</span>
                    </div>
                    <p className="text-[13.5px] leading-[1.78] text-[var(--text-secondary)]">
                      {s.tokens.map((tok, i) =>
                        tok.tone === "pos" ? (
                          <mark key={i} className="rounded-[3px] bg-emerald-100 px-0.5 text-emerald-900">{tok.text}</mark>
                        ) : tok.tone === "neg" ? (
                          <mark key={i} className="rounded-[3px] bg-rose-100 px-0.5 text-rose-900">{tok.text}</mark>
                        ) : tok.tone === "unc" ? (
                          <mark key={i} className="rounded-[3px] bg-amber-100 px-0.5 text-amber-900">{tok.text}</mark>
                        ) : (
                          <span key={i}>{tok.text}</span>
                        )
                      )}
                    </p>
                  </article>
                ))
              ) : null}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
