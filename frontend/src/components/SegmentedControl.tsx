"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

interface Props<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  size?: "sm" | "xs";
}

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "sm",
}: Props<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pill, setPill] = useState<{ x: number; w: number; ready: boolean }>({
    x: 0,
    w: 0,
    ready: false,
  });

  const measure = useCallback(
    (animate: boolean) => {
      const activeEl = btnRefs.current[value];
      if (!activeEl) return;
      setPill((prev) => ({
        x: activeEl.offsetLeft,
        w: activeEl.offsetWidth,
        ready: animate ? prev.ready || true : prev.ready,
      }));
    },
    [value]
  );

  useLayoutEffect(() => {
    measure(false);
    const id = requestAnimationFrame(() => {
      setPill((prev) => ({ ...prev, ready: true }));
    });
    return () => cancelAnimationFrame(id);
  }, [measure]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const padCls = size === "xs" ? "px-2.5 py-1 text-[12px]" : "px-3 py-1.5 text-[12.5px]";

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className="relative inline-flex items-center rounded-[8px] bg-[var(--bg-well)] p-0.5 ring-1 ring-black/[0.05] select-none"
    >
      {pill.w > 0 && (
        <span
          aria-hidden="true"
          data-ready={pill.ready ? "true" : "false"}
          className="seg-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[6px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-black/[0.06]"
          style={{
            width: `${pill.w}px`,
            transform: `translateX(${pill.x}px)`,
          }}
        />
      )}
      {options.map((opt) => {
        const selected = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(node) => {
              btnRefs.current[opt.id] = node;
            }}
            role="tab"
            type="button"
            aria-selected={selected}
            onClick={() => onChange(opt.id)}
            className={`tap-press relative z-10 rounded-[6px] font-medium whitespace-nowrap cursor-pointer ${padCls} ${
              selected ? "text-[var(--text-primary)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
