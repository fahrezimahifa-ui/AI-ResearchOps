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
import { ArrowUpRight, Download } from "lucide-react";

import { apiGet, exportUrl, fmtPct } from "@/lib/api";
import type { EventStudyResponse } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";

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
    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 shadow-md text-xs space-y-1">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono font-semibold text-zinc-950">{pt.ticker}</span>
        <span className="text-[11px] text-zinc-400">{pt.fiscal_period}</span>
      </div>
      <p className="text-[11px] text-zinc-500">{pt.company_name}</p>
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-zinc-100 tabular-nums">
        <span className="text-zinc-400">Polarity</span>
        <span className={pt.sentiment_polarity >= 0 ? "text-emerald-600 font-medium" : "text-red-600 font-medium"}>
          {pt.sentiment_polarity >= 0 ? "+" : ""}
          {pt.sentiment_polarity.toFixed(3)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-zinc-400">CAR</span>
        <span className={pt.active_car_pct >= 0 ? "text-emerald-600 font-medium" : "text-red-600 font-medium"}>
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

  const st = data?.stats;

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6 py-6 space-y-5">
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
          className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </a>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Unified Statistical Strip */}
      {st && (
        <div className="rounded-xl border border-zinc-200 bg-white grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-zinc-100">
          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">Pearson r</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                {st.pearson_r.toFixed(3)}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                p {st.pearson_p < 0.001 ? "< 0.001" : st.pearson_p.toFixed(3)}
              </span>
            </div>
          </div>

          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">Spearman ρ</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                {st.spearman_rho.toFixed(3)}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                p {st.spearman_p < 0.001 ? "< 0.001" : st.spearman_p.toFixed(3)}
              </span>
            </div>
          </div>

          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">OLS R²</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                {st.r_squared.toFixed(3)}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                t = {st.ols_t_stat.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="px-4 py-3.5">
            <span className="text-xs text-zinc-500 block">Long-short spread</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span
                className={`text-xl font-semibold tracking-tight tabular-nums ${
                  st.long_short_spread_pct >= 0 ? "text-emerald-600" : "text-red-600"
                }`}
              >
                {fmtPct(st.long_short_spread_pct, 2, true)}
              </span>
              <span className="text-xs text-zinc-400">tercile</span>
            </div>
          </div>

          <div className="px-4 py-3.5 col-span-2 lg:col-span-1">
            <span className="text-xs text-zinc-500 block">Welch t-test</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                {st.welch_t_stat.toFixed(2)}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                p {st.welch_p_value < 0.001 ? "< 0.001" : st.welch_p_value.toFixed(3)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Dual Clean Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-[14px] font-semibold tracking-tight text-zinc-950">
              Tone Polarity vs {windowLen.toUpperCase()} Abnormal Return
            </h2>
            {st && (
              <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-600 tabular-nums">
                y = {st.ols_alpha.toFixed(2)} + {st.ols_beta.toFixed(2)}x
              </span>
            )}
          </div>
          <div className="h-[280px] w-full">
            {loading ? (
              <div className="h-full w-full bg-zinc-100 rounded-lg animate-pulse" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, bottom: 8, left: -14 }}>
                  <CartesianGrid stroke="#F4F4F5" />
                  <XAxis
                    type="number"
                    dataKey="sentiment_polarity"
                    name="Polarity"
                    domain={["auto", "auto"]}
                    tick={{ fill: "#71717A", fontSize: 11 }}
                    axisLine={{ stroke: "#E4E4E7" }}
                  />
                  <YAxis
                    type="number"
                    dataKey="active_car_pct"
                    name="CAR"
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: "#71717A", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ZAxis range={[60, 60]} />
                  <ReferenceLine y={0} stroke="#E4E4E7" />
                  <ReferenceLine x={0} stroke="#E4E4E7" />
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
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Scatter name="Top Tone" data={scatterTop} fill="#059669" />
                  <Scatter name="Mid Tone" data={scatterMid} fill="#71717A" />
                  <Scatter name="Bottom Tone" data={scatterBot} fill="#DC2626" />
                </ScatterChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 min-w-0">
          <h2 className="text-[14px] font-semibold tracking-tight text-zinc-950 mb-4">
            Post-Filing CAR Drift (t-1 to t+20)
          </h2>
          <div className="h-[280px] w-full">
            {loading ? (
              <div className="h-full w-full bg-zinc-100 rounded-lg animate-pulse" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.trajectory || []} margin={{ top: 10, right: 16, bottom: 8, left: -14 }}>
                  <CartesianGrid stroke="#F4F4F5" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#71717A", fontSize: 11 }}
                    axisLine={{ stroke: "#E4E4E7" }}
                    interval={3}
                  />
                  <YAxis
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: "#71717A", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine y={0} stroke="#E4E4E7" />
                  <ReferenceLine x="t=0" stroke="#A1A1AA" strokeDasharray="3 3" />
                  <Tooltip
                    formatter={(val: number) => [fmtPct(val, 2, true), ""]}
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #E4E4E7",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Line
                    type="monotone"
                    dataKey="top_tone_car_pct"
                    name="Top Tone"
                    stroke="#059669"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="all_filings_car_pct"
                    name="All Filings"
                    stroke="#A1A1AA"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="bottom_tone_car_pct"
                    name="Bottom Tone"
                    stroke="#DC2626"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* 24-Filing Table */}
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-100 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold tracking-tight text-zinc-950">Filings</h2>
          <span className="text-xs text-zinc-400 tabular-nums">{data?.n_filings || 0}</span>
        </div>
        <div className="overflow-x-auto desk-scroll max-h-[380px]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-zinc-50/95 border-b border-zinc-100 text-zinc-500 z-10">
              <tr>
                <th className="px-4 py-2.5 font-medium">Filing</th>
                <th className="px-3 py-2.5 font-medium">Date</th>
                <th className="px-3 py-2.5 font-medium">Tercile</th>
                <th className="px-3 py-2.5 font-medium text-right">Polarity</th>
                <th className="px-3 py-2.5 font-medium text-right">Uncertainty</th>
                <th className="px-3 py-2.5 font-medium text-right">5D CAR</th>
                <th className="px-3 py-2.5 font-medium text-right">20D CAR</th>
                <th className="px-4 py-2.5 font-medium text-right">Research</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {data?.filings.map((f) => (
                <tr key={f.filing_id} className="hover:bg-zinc-50/70 transition-colors">
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span className="font-mono font-medium text-zinc-950">{f.ticker}</span>{" "}
                    <span className="text-zinc-500">{f.fiscal_period}</span>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums text-zinc-500 whitespace-nowrap">
                    {f.filing_date}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        f.tercile === "Top Tone"
                          ? "bg-emerald-50 text-emerald-700"
                          : f.tercile === "Bottom Tone"
                          ? "bg-red-50 text-red-700"
                          : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {f.tercile}
                    </span>
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right tabular-nums font-medium ${
                      f.sentiment_polarity >= 0 ? "text-emerald-600" : "text-red-600"
                    }`}
                  >
                    {f.sentiment_polarity >= 0 ? "+" : ""}
                    {f.sentiment_polarity.toFixed(3)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-zinc-500">
                    {f.uncertainty_index.toFixed(2)}%
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right tabular-nums font-medium ${
                      f.car_5d_pct >= 0 ? "text-emerald-600" : "text-red-600"
                    }`}
                  >
                    {fmtPct(f.car_5d_pct, 2, true)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right tabular-nums font-medium ${
                      f.car_20d_pct >= 0 ? "text-emerald-600" : "text-red-600"
                    }`}
                  >
                    {fmtPct(f.car_20d_pct, 2, true)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenInRag(f.ticker)}
                      className="inline-flex items-center gap-0.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
                    >
                      Open
                      <ArrowUpRight className="h-3.5 w-3.5" />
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
