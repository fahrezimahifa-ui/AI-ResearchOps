"use client";

import React, { useId } from "react";

/**
 * FinTrack-inspired dot-matrix spotlight sparkline with guaranteed 1:1 round dots.
 */
interface DotMatrixSparklineProps {
  values: number[];
  spotlightColor?: string;
  mutedColor?: string;
  rows?: number;
}

export const DotMatrixSparkline = React.memo(function DotMatrixSparkline({
  values,
  spotlightColor = "#047857",
  mutedColor = "#D4D8E1",
  rows = 5,
}: DotMatrixSparklineProps) {
  const series = values.length > 0 ? values : [1, 2, 3, 2, 4, 3];
  const maxVal = Math.max(...series, 0.001);
  const peakIdx = series.indexOf(maxVal);

  return (
    <div className="flex w-full items-end justify-between gap-1" aria-hidden="true">
      {series.map((v, colIdx) => {
        const lit = Math.max(1, Math.min(rows, Math.round((Math.max(0, v) / maxVal) * rows)));
        const isHot = Math.abs(colIdx - peakIdx) <= 1 && v > 0;

        return (
          <div key={colIdx} className="flex flex-col-reverse items-center gap-[3px]">
            {Array.from({ length: rows }).map((_, rIdx) => {
              const active = rIdx < lit;
              return (
                <span
                  key={rIdx}
                  className="micro-dot block h-[4.5px] w-[4.5px] rounded-full"
                  style={{
                    backgroundColor: active
                      ? isHot
                        ? spotlightColor
                        : "#94A3B8"
                      : mutedColor,
                    opacity: active ? (isHot ? 0.92 : 0.72) : 0.34,
                  }}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
});

/**
 * Orbelo-inspired thin vertical micro-tick sparkline for calm editorial KPI cards.
 */
interface MicroTickSparklineProps {
  values: number[];
  accentColor?: string;
  mutedColor?: string;
  height?: number;
}

export const MicroTickSparkline = React.memo(function MicroTickSparkline({
  values,
  accentColor = "#09090B",
  mutedColor = "#CBD5E1",
  height = 28,
}: MicroTickSparklineProps) {
  const series = values.length > 0 ? values : [1, 1, 1, 1, 1, 1];
  const minVal = Math.min(...series);
  const maxVal = Math.max(...series);
  const span = Math.max(maxVal - minVal, 0.001);
  const useRangeScale = minVal > 0 && minVal / Math.max(maxVal, 0.001) > 0.55;
  const count = series.length;

  return (
    <div
      className="flex w-full items-end justify-between gap-[3px]"
      style={{ height }}
      aria-hidden="true"
    >
      {series.map((v, i) => {
        const normalized = useRangeScale
          ? 0.22 + ((v - minVal) / span) * 0.78
          : v <= 0
          ? 0.14
          : Math.sqrt(v / Math.max(maxVal, 0.001));
        const h = Math.max(5, Math.round(normalized * height));
        const isRecent = i >= count - 3;
        return (
          <span
            key={i}
            className="micro-bar block w-[3px] shrink-0 rounded-full"
            style={{
              height: h,
              backgroundColor: isRecent ? accentColor : mutedColor,
              opacity: isRecent ? 0.92 - (count - 1 - i) * 0.16 : 0.72,
            }}
          />
        );
      })}
    </div>
  );
});

/**
 * Orbelo-inspired segmented capsule track with SVG diagonal hatch pattern
 * for non-color state differentiation (Rule 21).
 */
interface HatchedProgressBarProps {
  segments: Array<{
    ratio: number;
    tone: "ink" | "emerald" | "hatched-danger" | "hatched-muted" | "muted";
    label?: string;
  }>;
  height?: number;
}

export const HatchedProgressBar = React.memo(function HatchedProgressBar({ segments, height = 7 }: HatchedProgressBarProps) {
  const rawId = useId().replace(/:/g, "");
  const dangerPat = `ro-hatch-danger-${rawId}`;
  const mutedPat = `ro-hatch-muted-${rawId}`;
  const total = Math.max(
    segments.reduce((acc, s) => acc + Math.max(0, s.ratio), 0),
    0.001
  );

  let cursor = 0;
  const width = 320;
  const gap = 4;
  const usableW = width - Math.max(0, segments.length - 1) * gap;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      style={{ height }}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={dangerPat}
          width="6"
          height="6"
          patternTransform="rotate(45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <rect width="6" height="6" fill="#FFE4E6" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#BE123C" strokeWidth="2.2" />
        </pattern>
        <pattern
          id={mutedPat}
          width="6"
          height="6"
          patternTransform="rotate(45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <rect width="6" height="6" fill="#F1F5F9" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#94A3B8" strokeWidth="2.1" />
        </pattern>
      </defs>

      {segments.map((seg, i) => {
        const segW = Math.max(10, (Math.max(0, seg.ratio) / total) * usableW);
        const x = cursor;
        cursor += segW + gap;

        const fill =
          seg.tone === "ink"
            ? "#09090B"
            : seg.tone === "emerald"
            ? "#047857"
            : seg.tone === "hatched-danger"
            ? `url(#${dangerPat})`
            : seg.tone === "hatched-muted"
            ? `url(#${mutedPat})`
            : "#E2E8F0";

        return (
          <rect
            key={i}
            className="hatch-seg"
            x={x}
            y={0}
            width={Math.max(6, Math.min(segW, width - x))}
            height={height}
            rx={height / 2}
            fill={fill}
          >
            {seg.label && <title>{seg.label}</title>}
          </rect>
        );
      })}
    </svg>
  );
});
