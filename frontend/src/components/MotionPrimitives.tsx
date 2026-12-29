"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface AnimatedNumberProps {
  value: number;
  format: (n: number) => string;
  durationMs?: number;
  className?: string;
}

export function AnimatedNumber({
  value,
  format,
  durationMs = 240,
  className,
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState<number>(value);
  const fromRef = useRef<number>(value);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const startVal = fromRef.current;
    if (!Number.isFinite(value) || startVal === value || prefersReducedMotion()) {
      fromRef.current = value;
      setDisplay(value);
      return;
    }

    const t0 = performance.now();
    const delta = value - startVal;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = startVal + delta * eased;
      fromRef.current = cur;
      setDisplay(cur);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        fromRef.current = value;
        setDisplay(value);
      }
    };

    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, durationMs]);

  return <span className={className}>{format(display)}</span>;
}

export function useSlidingNavIndicator(
  navRef: React.RefObject<HTMLElement | null>,
  depsKey: string
) {
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number; ready: boolean }>({
    top: 0,
    left: 0,
    width: 0,
    height: 0,
    ready: false,
  });

  const measure = useCallback(
    (animate: boolean) => {
      const nav = navRef.current;
      if (!nav) return;
      const active = nav.querySelector<HTMLElement>('[data-nav-active="true"]');
      if (!active) {
        setRect((p) => ({ ...p, height: 0 }));
        return;
      }
      const navBox = nav.getBoundingClientRect();
      const itemBox = active.getBoundingClientRect();
      const top = itemBox.top - navBox.top + nav.scrollTop;
      const left = itemBox.left - navBox.left;
      setRect((prev) => ({
        top,
        left,
        width: itemBox.width,
        height: itemBox.height,
        ready: animate ? prev.ready || true : prev.ready,
      }));
    },
    [navRef]
  );

  useLayoutEffect(() => {
    measure(false);
    const id = requestAnimationFrame(() => setRect((p) => ({ ...p, ready: true })));
    return () => cancelAnimationFrame(id);
  }, [measure, depsKey]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(nav);
    return () => ro.disconnect();
  }, [navRef, measure]);

  return rect;
}
