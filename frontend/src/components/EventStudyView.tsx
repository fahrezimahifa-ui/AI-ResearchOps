"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { ArrowUpRight, CheckCircle2, Download, Minus, TrendingDown, TrendingUp } from "lucide-react";

import { apiGet, exportUrl, fmtPct } from "@/lib/api";
import type { EventStudyResponse } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";
import { DotMatrixSparkline } from "@/components/MicroCharts";

interface Props {
  onOpenInRag: (ticker: string) => void;
}

type FilingPoint = EventStudyResponse["filings"][number];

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

function ScatterTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: FilingPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="space-y-1 rounded-[10px] border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-[12px] shadow-md">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono font-medium text-[var(--text-primary)]">{pt.ticker}</span>
        <span className="text-[11px] text-[var(--text-muted)]">{pt.fiscal_period}</span>
      </div>
      <p className="text-[11.5px] text-[var(--text-secondary)]">{pt.company_name}</p>
      <div className="flex items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-1.5 tabular-nums">
        <span className="text-[var(--text-muted)]">Polarity</span>
        <span className={pt.sentiment_polarity >= 0 ? "font-medium text-[var(--sem-emerald)]" : "font-medium text-[var(--sem-red)]"}>
          {pt.sentiment_polarity >= 0 ? "+" : ""}
          {pt.sentiment_polarity.toFixed(3)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[var(--text-muted)]">CAR</span>
        <span className={pt.active_car_pct >= 0 ? "font-medium text-[var(--sem-emerald)]" : "font-medium text-[var(--sem-red)]"}>
          {fmtPct(pt.active_car_pct, 2, true)}
        </span>
      </div>
    </div>
  );
}

export default function EventStudyView({ onOpenInRag }: Props) {
  const [market, setMarket] = useState<"ALL" | "US" | "IDX">("ALL");
  const [windowLen, setWindowLen] = useState<"5d" | "10d" | "20d">("5d");
  const [data, setData] = useState<EventStudyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    apiGet<EventStudyResponse>(`/api/event-study?market=${market}&window=${windowLen}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load event study."))
      .finally(() => setLoading(false));
  }, [market, windowLen]);

  const scatterTop = useMemo(
    () => (data?.filings || []).filter((f) => f.tercile === "Top Tone"),
    [data]
  );
  const scatterMid = useMemo(
    () => (data?.filings || []).filter((f) => f.tercile === "Mid Tone"),
    [data]
  );
  const scatterBot = useMemo(
    () => (data?.filings || []).filter((f) => f.tercile === "Bottom Tone"),
    [data]
  );

  // Real-data sorted CAR magnitude profile for FinTrack dot-matrix spotlight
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
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            options={MARKET_OPTIONS}
            value={market}
            ariaLabel="Market filter"
            size="xs"
            onChange={setMarket}
          />
          <SegmentedControl
            options={WINDOW_OPTIONS}
            value={windowLen}
            ariaLabel="CAR window"
            size="xs"
            onChange={setWindowLen}
          />
        </div>

        <a
          href={exportUrl("event_study")}
          className="btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-medium"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
          Export CSV
        </a>
      </div>

      {error && (
        <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">
          {error}
        </div>
      )}

      {/* Asymmetric FinTrack Statistical Alpha Bento */}
      {loading && !st ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12" aria-busy="true">
          <div className="skeleton h-[170px] lg:col-span-5" />
          <div className="skeleton h-[170px] lg:col-span-7" />
        </div>
      ) : st ? (
        <section
          className={`grid grid-cols-1 gap-3 lg:grid-cols-12 transition-opacity duration-150 ${
            loading ? "opacity-65" : "opacity-100"
          }`}
          aria-label="Event study statistics"
        >
          {/* Focal Long-Short Spread Card */}
          <div className="card-surface flex flex-col justify-between p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                  Long-short tercile spread ({windowLen.toUpperCase()})
                </span>
                <span className="status-tag bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)] tabular-nums">
                  <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                  p {st.welch_p_value < 0.001 ? "< 0.001" : st.welch_p_value.toFixed(3)}
                </span>
              </div>

              <div key={`${market}-${windowLen}`} className="value-swap mt-2 flex items-baseline gap-2.5">
                <span
                  className={`text-[38px] font-light leading-none tracking-[-0.035em] tabular-nums ${
                    st.long_short_spread_pct >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"
                  }`}
                >
                  {fmtPct(st.long_short_spread_pct, 2, true)}
                </span>
                <span className="text-[12px] text-[var(--text-muted)]">
                  Top vs Bottom tone
                </span>
              </div>
            </div>

            <div className="mt-4">
              <DotMatrixSparkline values={carDistribution} spotlightColor="#047857" rows={5} />
            </div>
          </div>

          {/* Right Companion Hairline 4-Metric Statistical Strip */}
          <div className="card-surface grid grid-cols-2 divide-x divide-y divide-[var(--border-subtle)] lg:col-span-7">
            <div className="p-5">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">Pearson r</span>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">
                  {st.pearson_r.toFixed(3)}
                </span>
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">
                  p {st.pearson_p < 0.001 ? "< 0.001" : st.pearson_p.toFixed(3)}
                </span>
              </div>
            </div>

            <div className="p-5">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">Spearman ρ</span>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">
                  {st.spearman_rho.toFixed(3)}
                </span>
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">
                  p {st.spearman_p < 0.001 ? "< 0.001" : st.spearman_p.toFixed(3)}
                </span>
              </div>
            </div>

            <div className="p-5">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">OLS R²</span>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">
                  {st.r_squared.toFixed(3)}
                </span>
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">
                  t = {st.ols_t_stat.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="p-5">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">Welch t-test</span>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[24px] font-normal tracking-[-0.025em] text-[var(--text-primary)] tabular-nums">
                  {st.welch_t_stat.toFixed(2)}
                </span>
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">
                  {data?.n_filings || 0} filings
                </span>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Dual Clean Charts */}
      <div
        className={`grid grid-cols-1 gap-3 xl:grid-cols-2 transition-opacity duration-150 ${
          loading ? "opacity-65" : "opacity-100"
        }`}
      >
        <div className="card-surface min-w-0 p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Tone polarity vs {windowLen.toUpperCase()} abnormal return
            </h2>
            {st && (
              <span className="rounded-[6px] bg-[var(--bg-well)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                y = {st.ols_alpha.toFixed(2)} + {st.ols_beta.toFixed(2)}x
              </span>
            )}
          </div>
          <div className="h-[276px] w-full">
            {loading ? (
              <div className="skeleton h-full w-full rounded-[10px]" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, bottom: 8, left: -14 }}>
                  <CartesianGrid stroke="#EEF0F4" />
                  <XAxis
                    type="number"
                    dataKey="sentiment_polarity"
                    name="Polarity"
                    domain={["auto", "auto"]}
                    tick={{ fill: "#64748B", fontSize: 11 }}
                    axisLine={{ stroke: "#E2E8F0" }}
                    tickLine={false}
                  />
                  <YAxis
                    type="number"
                    dataKey="active_car_pct"
                    name="CAR"
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: "#64748B", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ZAxis range={[64, 64]} />
                  <ReferenceLine y={0} stroke="#E2E8F0" />
                  <ReferenceLine x={0} stroke="#E2E8F0" />
                  {data?.ols_line && data.ols_line.length === 2 && (
                    <ReferenceLine
                      segment={[
                        { x: data.ols_line[0].x, y: data.ols_line[0].y },
                        { x: data.ols_line[1].x, y: data.ols_line[1].y },
                      ]}
                      stroke="#09090B"
                      strokeWidth={1.75}
                      strokeDasharray="5 4"
                      ifOverflow="extendDomain"
                    />
                  )}
                  <Tooltip content={<ScatterTooltip />} cursor={{ strokeDasharray: "3 3" }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Scatter name="Top Tone" data={scatterTop} fill="#047857" animationDuration={260} animationEasing="ease-out" />
                  <Scatter name="Mid Tone" data={scatterMid} fill="#64748B" animationDuration={260} animationEasing="ease-out" />
                  <Scatter name="Bottom Tone" data={scatterBot} fill="#BE123C" animationDuration={260} animationEasing="ease-out" />
                </ScatterChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card-surface min-w-0 p-6">
          <h2 className="mb-4 text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
            Post-filing CAR drift (t-1 to t+20)
          </h2>
          <div className="h-[276px] w-full">
            {loading ? (
              <div className="skeleton h-full w-full rounded-[10px]" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.trajectory || []} margin={{ top: 10, right: 16, bottom: 8, left: -14 }}>
                  <CartesianGrid stroke="#EEF0F4" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#64748B", fontSize: 11 }}
                    axisLine={{ stroke: "#E2E8F0" }}
                    tickLine={false}
                    interval={3}
                  />
                  <YAxis
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: "#64748B", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine y={0} stroke="#E2E8F0" />
                  <ReferenceLine x="t=0" stroke="#94A3B8" strokeDasharray="3 3" />
                  <Tooltip
                    formatter={(val: number) => [fmtPct(val, 2, true), ""]}
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid rgba(9,9,11,0.08)",
                      borderRadius: 10,
                      fontSize: 12,
                      boxShadow: "0 4px 16px rgba(9,9,11,0.06)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="top_tone_car_pct" name="Top Tone" stroke="#047857" strokeWidth={2} dot={false} animationDuration={260} animationEasing="ease-out" />
                  <Line type="monotone" dataKey="all_filings_car_pct" name="All Filings" stroke="#94A3B8" strokeWidth={1.5} strokeDasharray="4 4" dot={false} animationDuration={260} animationEasing="ease-out" />
                  <Line type="monotone" dataKey="bottom_tone_car_pct" name="Bottom Tone" stroke="#BE123C" strokeWidth={2} dot={false} animationDuration={260} animationEasing="ease-out" />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* 24-Filing Table */}
      <div className="card-surface overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
            Filings corpus
          </h2>
          <span className="text-[12px] tabular-nums text-[var(--text-muted)]">
            {data?.n_filings || 0} filings
          </span>
        </div>
        <div className="desk-scroll max-h-[380px] overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[12.5px]">
            <thead className="sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-[var(--bg-well)]/95 text-[11.5px] font-medium text-[var(--text-muted)] backdrop-blur-xs">
              <tr>
                <th className="px-6 py-3">Filing</th>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Tercile</th>
                <th className="px-3 py-3 text-right">Polarity</th>
                <th className="px-3 py-3 text-right">Uncertainty</th>
                <th className="px-3 py-3 text-right">5D CAR</th>
                <th className="px-3 py-3 text-right">20D CAR</th>
                <th className="px-6 py-3 text-right">Research</th>
              </tr>
            </thead>
            <tbody key={`${market}-${windowLen}`} className="panel-enter divide-y divide-[var(--border-subtle)] tabular-nums">
              {data?.filings.map((f) => (
                <tr key={f.filing_id} className="interactive-row hover:bg-[var(--bg-well)]/50">
                  <td className="whitespace-nowrap px-6 py-3">
                    <span className="font-mono font-medium text-[var(--text-primary)]">{f.ticker}</span>{" "}
                    <span className="text-[var(--text-muted)]">{f.fiscal_period}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-[var(--text-muted)]">
                    {f.filing_date}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span
                      className={`status-tag ${
                        f.tercile === "Top Tone"
                          ? "bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)]"
                          : f.tercile === "Bottom Tone"
                          ? "bg-[var(--sem-red-soft)] text-[var(--sem-red)]"
                          : "bg-[var(--bg-well)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {f.tercile === "Top Tone" ? (
                        <TrendingUp className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                      ) : f.tercile === "Bottom Tone" ? (
                        <TrendingDown className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                      ) : (
                        <Minus className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                      )}
                      {f.tercile}
                    </span>
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-medium ${
                      f.sentiment_polarity >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"
                    }`}
                  >
                    {f.sentiment_polarity >= 0 ? "+" : ""}
                    {f.sentiment_polarity.toFixed(3)}
                  </td>
                  <td className="px-3 py-3 text-right text-[var(--text-muted)]">
                    {f.uncertainty_index.toFixed(2)}%
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-medium ${
                      f.car_5d_pct >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"
                    }`}
                  >
                    {fmtPct(f.car_5d_pct, 2, true)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-medium ${
                      f.car_20d_pct >= 0 ? "text-[var(--sem-emerald)]" : "text-[var(--sem-red)]"
                    }`}
                  >
                    {fmtPct(f.car_20d_pct, 2, true)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenInRag(f.ticker)}
                      className="tap-press inline-flex items-center gap-0.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Open
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.7} />
                    </button>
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
