"use client";

import { useState } from "react";
import { fmtPct } from "@/lib/api";

/* ── 1. Grouped Retrieval Ablation Bar Chart (Zero Recharts, Kinetic Hover + Gliding Tooltip) ── */
export interface AblationDatum {
  metric: string;
  BM25: number;
  Dense: number;
  "Hybrid RRF": number;
}

export function AblationBarSvg({ data }: { data: AblationDatum[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 680;
  const H = 260;
  const padL = 44;
  const padR = 16;
  const padT = 28;
  const padB = 42;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const yMin = 60;
  const yMax = 102;
  const yScale = (v: number) => padT + innerH - ((Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * innerH;
  const ticks = [60, 70, 80, 90, 100];
  const groupW = innerW / Math.max(data.length, 1);
  const barW = Math.min(40, groupW * 0.22);
  const gap = 8;

  const series: Array<{ key: keyof AblationDatum; label: string; color: string; bold?: boolean }> = [
    { key: "BM25", label: "BM25", color: "#CBD5E1" },
    { key: "Dense", label: "Dense", color: "#64748B" },
    { key: "Hybrid RRF", label: "Hybrid RRF", color: "#09090B", bold: true },
  ];

  const active = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="relative space-y-2" onMouseLeave={() => setHoverIdx(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="img" aria-label="Grouped bar chart comparing BM25, Dense, and Hybrid RRF across Recall@5, MRR, and NDCG@5">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={yScale(t)} y2={yScale(t)} stroke="#EEF0F4" strokeWidth="1" />
            <text x={padL - 8} y={yScale(t) + 3.5} textAnchor="end" fontSize="11" fill="#64748B" className="tabular-nums">
              {t}%
            </text>
          </g>
        ))}

        {data.map((d, gi) => {
          const cx = padL + gi * groupW + groupW / 2;
          const totalW = series.length * barW + (series.length - 1) * gap;
          const startX = cx - totalW / 2;
          const dimmed = hoverIdx !== null && hoverIdx !== gi;
          return (
            <g
              key={d.metric}
              onMouseEnter={() => setHoverIdx(gi)}
              style={{ cursor: "pointer", opacity: dimmed ? 0.38 : 1, transition: "opacity 140ms ease" }}
            >
              <rect x={cx - groupW / 2} y={padT} width={groupW} height={innerH + 24} fill="transparent" />
              {series.map((s, si) => {
                const val = Number(d[s.key] ?? 0);
                const x = startX + si * (barW + gap);
                const y = yScale(val);
                const h = Math.max(2, yScale(yMin) - y);
                return (
                  <g key={String(s.key)}>
                    <rect
                      className="chart-bar-y"
                      style={{ ["--i" as string]: gi * 3 + si }}
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx="4"
                      fill={s.color}
                    />
                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={s.bold ? "600" : "400"}
                      fill={s.bold ? "#09090B" : "#475569"}
                      className="tabular-nums"
                    >
                      {val.toFixed(1)}%
                    </text>
                  </g>
                );
              })}
              <text x={cx} y={H - 16} textAnchor="middle" fontSize="12" fontWeight="500" fill="#334155">
                {d.metric}
              </text>
            </g>
          );
        })}
      </svg>

      {active && hoverIdx !== null && (
        <div
          className="chart-tooltip-glide pointer-events-none absolute left-4 top-2 z-10 min-w-[168px] rounded-[10px] border border-[var(--border-subtle)] bg-white/95 px-3 py-2 text-[11.5px] shadow-md backdrop-blur-xs tabular-nums"
          style={{
            transform: `translate3d(${Math.min(380, hoverIdx * 175)}px, 0, 0)`,
          }}
        >
          <div className="mb-1 flex items-center justify-between gap-2 font-medium text-[var(--text-primary)]">
            <span>{active.metric}</span>
            <span className="text-[var(--sem-emerald)]">+{(active["Hybrid RRF"] - active.Dense).toFixed(1)} pp</span>
          </div>
          <div className="flex justify-between text-[var(--text-muted)]"><span>BM25</span><span>{active.BM25.toFixed(1)}%</span></div>
          <div className="flex justify-between text-[var(--text-secondary)]"><span>Dense</span><span>{active.Dense.toFixed(1)}%</span></div>
          <div className="flex justify-between font-medium text-[var(--text-primary)]"><span>Hybrid RRF</span><span>{active["Hybrid RRF"].toFixed(1)}%</span></div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-5 text-[12px] text-[var(--text-secondary)]">
        {series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── 2. Event Study Tone Polarity vs CAR Scatter + OLS Line ── */
export interface ScatterFilingPoint {
  filing_id: string;
  ticker: string;
  company_name: string;
  fiscal_period: string;
  sentiment_polarity: number;
  active_car_pct: number;
  tercile: "Top Tone" | "Mid Tone" | "Bottom Tone";
}

export function ScatterOlsSvg({
  points,
  olsLine,
}: {
  points: ScatterFilingPoint[];
  olsLine: { x: number; y: number }[];
}) {
  const [hovered, setHovered] = useState<ScatterFilingPoint | null>(null);
  const W = 560;
  const H = 264;
  const padL = 44;
  const padR = 20;
  const padT = 16;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const xs = points.map((p) => p.sentiment_polarity);
  const ys = points.map((p) => p.active_car_pct);
  const xMin = Math.min(-0.8, ...(xs.length ? xs : [-0.5])) - 0.1;
  const xMax = Math.max(0.9, ...(xs.length ? xs : [0.5])) + 0.1;
  const yMin = Math.floor(Math.min(-4, ...(ys.length ? ys : [-2])) - 1);
  const yMax = Math.ceil(Math.max(6, ...(ys.length ? ys : [4])) + 1);

  const sx = (v: number) => padL + ((v - xMin) / Math.max(0.01, xMax - xMin)) * innerW;
  const sy = (v: number) => padT + innerH - ((v - yMin) / Math.max(0.01, yMax - yMin)) * innerH;

  const xTicks = [-0.8, -0.4, 0, 0.4, 0.8].filter((t) => t >= xMin && t <= xMax);
  const yStep = Math.max(2, Math.round((yMax - yMin) / 4));
  const yTicks: number[] = [];
  for (let y = Math.ceil(yMin / yStep) * yStep; y <= yMax; y += yStep) yTicks.push(y);

  const colorOf = (t: ScatterFilingPoint["tercile"]) =>
    t === "Top Tone" ? "#047857" : t === "Bottom Tone" ? "#BE123C" : "#64748B";

  const tipX = hovered ? Math.min(270, Math.max(12, ((sx(hovered.sentiment_polarity) - padL) / innerW) * 280)) : 0;

  return (
    <div className="relative space-y-2" onMouseLeave={() => setHovered(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="img" aria-label="Scatter plot of Loughran-McDonald tone polarity versus abnormal return with OLS regression line">
        {yTicks.map((t) => (
          <g key={`y-${t}`}>
            <line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? "#CBD5E1" : "#EEF0F4"} strokeWidth="1" />
            <text x={padL - 8} y={sy(t) + 3.5} textAnchor="end" fontSize="10.5" fill="#64748B" className="tabular-nums">
              {t}%
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <g key={`x-${t}`}>
            <line x1={sx(t)} x2={sx(t)} y1={padT} y2={H - padB} stroke={t === 0 ? "#CBD5E1" : "#EEF0F4"} strokeWidth="1" />
            <text x={sx(t)} y={H - 12} textAnchor="middle" fontSize="10.5" fill="#64748B" className="tabular-nums">
              {t.toFixed(1)}
            </text>
          </g>
        ))}

        {olsLine.length === 2 && (
          <line
            className="chart-line-draw"
            x1={sx(olsLine[0].x)}
            y1={sy(olsLine[0].y)}
            x2={sx(olsLine[1].x)}
            y2={sy(olsLine[1].y)}
            stroke="#09090B"
            strokeWidth="1.75"
            strokeDasharray="5 4"
          />
        )}

        {points.map((pt, idx) => {
          const isH = hovered?.filing_id === pt.filing_id;
          const dimmed = hovered !== null && !isH;
          return (
            <g key={pt.filing_id} onMouseEnter={() => setHovered(pt)} style={{ cursor: "pointer" }}>
              <circle cx={sx(pt.sentiment_polarity)} cy={sy(pt.active_car_pct)} r={11} fill="transparent" />
              <circle
                className="chart-dot-pop"
                style={{ ["--i" as string]: idx }}
                cx={sx(pt.sentiment_polarity)}
                cy={sy(pt.active_car_pct)}
                r={isH ? 6.8 : 4.8}
                fill={colorOf(pt.tercile)}
                fillOpacity={dimmed ? 0.3 : isH ? 1 : 0.9}
                stroke="#FFFFFF"
                strokeWidth="1.35"
              />
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div
          className="chart-tooltip-glide pointer-events-none absolute left-2 top-2 z-10 min-w-[172px] rounded-[10px] border border-[var(--border-subtle)] bg-white/95 px-3 py-2 text-[11.5px] shadow-md backdrop-blur-xs"
          style={{ transform: `translate3d(${tipX}px, 0, 0)` }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-medium text-[var(--text-primary)]">{hovered.ticker}</span>
            <span className="text-[var(--text-muted)]">{hovered.fiscal_period}</span>
          </div>
          <div className="mt-1 flex justify-between tabular-nums text-[var(--text-secondary)]">
            <span>Polarity</span>
            <span className="font-medium text-[var(--text-primary)]">
              {hovered.sentiment_polarity >= 0 ? "+" : ""}{hovered.sentiment_polarity.toFixed(3)}
            </span>
          </div>
          <div className="flex justify-between tabular-nums text-[var(--text-secondary)]">
            <span>CAR</span>
            <span className={hovered.active_car_pct >= 0 ? "font-medium text-[var(--sem-emerald)]" : "font-medium text-[var(--sem-red)]"}>
              {fmtPct(hovered.active_car_pct, 2, true)}
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-5 text-[12px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#047857]" />Top Tone</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#64748B]" />Mid Tone</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#BE123C]" />Bottom Tone</span>
      </div>
    </div>
  );
}

/* ── 3. Post-Filing Cumulative Abnormal Return Drift Line Chart ── */
export interface CarPoint {
  day: number;
  label: string;
  top_tone_car_pct: number;
  bottom_tone_car_pct: number;
  all_filings_car_pct: number;
}

export function CarDriftSvg({ data }: { data: CarPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 560;
  const H = 264;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const allVals = data.flatMap((d) => [d.top_tone_car_pct, d.bottom_tone_car_pct, d.all_filings_car_pct]);
  const yMin = Math.floor(Math.min(-3, ...(allVals.length ? allVals : [-2])) - 0.5);
  const yMax = Math.ceil(Math.max(5, ...(allVals.length ? allVals : [4])) + 0.5);
  const sx = (idx: number) => padL + (idx / Math.max(data.length - 1, 1)) * innerW;
  const sy = (v: number) => padT + innerH - ((v - yMin) / Math.max(0.01, yMax - yMin)) * innerH;

  const mkPath = (key: "top_tone_car_pct" | "all_filings_car_pct" | "bottom_tone_car_pct") =>
    data.map((d, i) => `${i === 0 ? "M" : "L"} ${sx(i).toFixed(1)} ${sy(d[key]).toFixed(1)}`).join(" ");

  const yStep = Math.max(1.5, Math.round((yMax - yMin) / 4));
  const yTicks: number[] = [];
  for (let y = Math.ceil(yMin / yStep) * yStep; y <= yMax; y += yStep) yTicks.push(Number(y.toFixed(1)));
  const activePt = hoverIdx !== null ? data[hoverIdx] : null;
  const t0Idx = data.findIndex((d) => d.day === 0);
  const tipX = hoverIdx !== null ? Math.min(280, Math.max(12, (hoverIdx / Math.max(data.length - 1, 1)) * 280)) : 0;

  return (
    <div className="relative space-y-2" onMouseLeave={() => setHoverIdx(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="img" aria-label="Post-filing cumulative abnormal return trajectories from t-1 to t+20">
        {yTicks.map((t) => (
          <g key={`y-${t}`}>
            <line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? "#CBD5E1" : "#EEF0F4"} strokeWidth="1" />
            <text x={padL - 8} y={sy(t) + 3.5} textAnchor="end" fontSize="10.5" fill="#64748B" className="tabular-nums">
              {t}%
            </text>
          </g>
        ))}

        {t0Idx >= 0 && (
          <line x1={sx(t0Idx)} x2={sx(t0Idx)} y1={padT} y2={H - padB} stroke="#94A3B8" strokeDasharray="3 3" strokeWidth="1" />
        )}

        {data.length > 0 && (
          <g className="chart-line-draw">
            <path d={mkPath("all_filings_car_pct")} fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="4 4" />
            <path d={mkPath("top_tone_car_pct")} fill="none" stroke="#047857" strokeWidth="2.1" strokeLinejoin="round" />
            <path d={mkPath("bottom_tone_car_pct")} fill="none" stroke="#BE123C" strokeWidth="2.1" strokeLinejoin="round" />
          </g>
        )}

        {data.map((d, i) => (
          <g key={d.day}>
            {(i === 0 || (i % 4 === 0 && i < data.length - 2) || i === data.length - 1) && (
              <text x={sx(i)} y={H - 12} textAnchor="middle" fontSize="10.5" fill="#64748B">
                {d.label}
              </text>
            )}
            <rect
              x={sx(i) - innerW / Math.max(data.length * 2, 2)}
              y={padT}
              width={innerW / Math.max(data.length, 1)}
              height={innerH}
              fill="transparent"
              style={{ cursor: "crosshair" }}
              onMouseEnter={() => setHoverIdx(i)}
            />
          </g>
        ))}

        {hoverIdx !== null && activePt && (
          <g>
            <line
              x1={sx(hoverIdx)}
              x2={sx(hoverIdx)}
              y1={padT}
              y2={H - padB}
              stroke="#09090B"
              strokeOpacity="0.22"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <circle cx={sx(hoverIdx)} cy={sy(activePt.top_tone_car_pct)} r="4.2" fill="#047857" stroke="#FFFFFF" strokeWidth="1.4" />
            <circle cx={sx(hoverIdx)} cy={sy(activePt.all_filings_car_pct)} r="3.2" fill="#64748B" stroke="#FFFFFF" strokeWidth="1.2" />
            <circle cx={sx(hoverIdx)} cy={sy(activePt.bottom_tone_car_pct)} r="4.2" fill="#BE123C" stroke="#FFFFFF" strokeWidth="1.4" />
          </g>
        )}
      </svg>

      {activePt && (
        <div
          className="chart-tooltip-glide pointer-events-none absolute left-2 top-2 z-10 min-w-[152px] rounded-[10px] border border-[var(--border-subtle)] bg-white/95 px-3 py-2 text-[11.5px] shadow-md backdrop-blur-xs tabular-nums"
          style={{ transform: `translate3d(${tipX}px, 0, 0)` }}
        >
          <div className="mb-1 font-medium text-[var(--text-primary)]">{activePt.label}</div>
          <div className="flex justify-between text-[var(--sem-emerald)]"><span>Top Tone</span><span>{fmtPct(activePt.top_tone_car_pct, 2, true)}</span></div>
          <div className="flex justify-between text-[var(--text-muted)]"><span>All</span><span>{fmtPct(activePt.all_filings_car_pct, 2, true)}</span></div>
          <div className="flex justify-between text-[var(--sem-red)]"><span>Bottom</span><span>{fmtPct(activePt.bottom_tone_car_pct, 2, true)}</span></div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-5 text-[12px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3.5 bg-[#047857]" />Top Tone</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3.5 border-t border-dashed border-[#94A3B8]" />All Filings</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3.5 bg-[#BE123C]" />Bottom Tone</span>
      </div>
    </div>
  );
}

/* ── 4. SQL Query Auto-Chart (Animated Horizontal Bars + Focus Dimming) ── */
export function SqlAutoChartSvg({
  rows,
  labelCol,
  valueCol,
}: {
  rows: Record<string, string | number | null>[];
  labelCol: string;
  valueCol: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const sliced = rows.slice(0, 12);
  const maxAbs = Math.max(...sliced.map((r) => Math.abs(Number(r[valueCol] ?? 0))), 0.001);
  return (
    <div className="space-y-2.5 p-6" onMouseLeave={() => setHoverIdx(null)}>
      <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
        <span>Charting <span className="font-mono text-[var(--text-primary)]">{valueCol}</span> by <span className="font-mono text-[var(--text-primary)]">{labelCol}</span></span>
        <span className="tabular-nums">Top {sliced.length} rows</span>
      </div>
      <div className="space-y-2">
        {sliced.map((row, idx) => {
          const val = Number(row[valueCol] ?? 0);
          const pct = Math.max(2, (Math.abs(val) / maxAbs) * 100);
          const neg = val < 0;
          const dimmed = hoverIdx !== null && hoverIdx !== idx;
          return (
            <div
              key={idx}
              onMouseEnter={() => setHoverIdx(idx)}
              style={{ opacity: dimmed ? 0.42 : 1, transition: "opacity 130ms ease" }}
              className="grid cursor-pointer grid-cols-[110px_1fr_76px] items-center gap-3 text-[12px]"
            >
              <span className="truncate font-mono text-[11.5px] font-medium text-[var(--text-primary)]">
                {String(row[labelCol] ?? "—")}
              </span>
              <div className="h-3 w-full overflow-hidden rounded-[4px] bg-[var(--bg-well)]">
                <div
                  className="bar-enter h-full rounded-[4px]"
                  style={{
                    ["--i" as string]: idx,
                    width: `${pct}%`,
                    backgroundColor: neg ? "#BE123C" : "#09090B",
                  }}
                />
              </div>
              <span className={`text-right font-medium tabular-nums ${neg ? "text-[var(--sem-red)]" : "text-[var(--text-primary)]"}`}>
                {val.toLocaleString("en-US", { maximumFractionDigits: 2 })}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
