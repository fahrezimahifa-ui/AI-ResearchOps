"use client";

import { ArrowRight, BarChart3, KeyRound, Play, Search, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Issuer, TabId } from "@/lib/types";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  issuers: Issuer[];
  onNavigate: (tab: TabId) => void;
  onOpenTicker: (ticker: string) => void;
  onOpenSettings: (section: "byok" | "ingest") => void;
  onRefresh: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  desc: string;
  icon: typeof Search;
  action: () => void;
}

export default function CommandPalette({
  open,
  onClose,
  issuers,
  onNavigate,
  onOpenTicker,
  onOpenSettings,
  onRefresh,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const views: PaletteItem[] = [
      { id: "v-rag", group: "Views", label: "Research desk", desc: "Streaming Hybrid RAG + SQL comparison", icon: ArrowRight, action: () => onNavigate("rag") },
      { id: "v-sql", group: "Views", label: "SQL guard", desc: "sqlglot AST editor, schema & chart view", icon: ArrowRight, action: () => onNavigate("sql") },
      { id: "v-eval", group: "Views", label: "Evaluations", desc: "55+ golden suite, diffs & custom cases", icon: BarChart3, action: () => onNavigate("eval") },
      { id: "v-traces", group: "Views", label: "Traces", desc: "OpenTelemetry waterfall, payloads & OTLP", icon: ArrowRight, action: () => onNavigate("traces") },
      { id: "v-ev", group: "Views", label: "Event study", desc: "LM filing tone vs CAR & prose highlights", icon: ArrowRight, action: () => onNavigate("event-study") },
    ];
    const actions: PaletteItem[] = [
      { id: "a-byok", group: "Actions", label: "Configure BYOK Gemini key", desc: "Session-only key stored in browser memory", icon: KeyRound, action: () => onOpenSettings("byok") },
      { id: "a-ing", group: "Actions", label: "Add BYOD filing / SEC EDGAR", desc: "Chunk, tone-score & index custom prose", icon: Upload, action: () => onOpenSettings("ingest") },
      { id: "a-ref", group: "Actions", label: "Refresh corpus & telemetry", desc: "Reload overview metrics and issuers", icon: Play, action: onRefresh },
    ];
    const issItems: PaletteItem[] = issuers.slice(0, 14).map((iss) => ({
      id: `i-${iss.ticker}`,
      group: "Issuers",
      label: `${iss.ticker}`,
      desc: `${iss.company_name} (${iss.market})`,
      icon: Search,
      action: () => onOpenTicker(iss.ticker),
    }));
    return [...views, ...actions, ...issItems];
  }, [issuers, onNavigate, onOpenTicker, onOpenSettings, onRefresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter((it) => `${it.label} ${it.desc} ${it.group}`.toLowerCase().includes(q));
  }, [allItems, query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter" && filtered[idx]) {
        e.preventDefault();
        filtered[idx].action();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, idx, onClose]);

  if (!open) return null;

  const groups = Array.from(new Set(filtered.map((f) => f.group)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="backdrop-enter fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={onClose} />
      <div className="panel-enter relative z-10 w-full max-w-[540px] overflow-hidden rounded-[14px] border border-[var(--border-strong)] bg-white shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIdx(0);
            }}
            placeholder="Jump to view, issuer, BYOD upload, or action..."
            className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
            Esc
          </kbd>
        </div>

        <div className="desk-scroll max-h-[340px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12.5px] text-[var(--text-muted)]">
              No matching views, issuers, or actions.
            </div>
          ) : (
            groups.map((grp) => (
              <div key={grp} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">{grp}</div>
                {filtered
                  .filter((f) => f.group === grp)
                  .map((item) => {
                    const flatIndex = filtered.indexOf(item);
                    const active = flatIndex === idx;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setIdx(flatIndex)}
                        onClick={() => {
                          item.action();
                          onClose();
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-left cursor-pointer ${
                          active ? "bg-[var(--bg-well)] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-well)]/60"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
                          <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">{item.label}</span>
                          <span className="truncate text-[11.5px] text-[var(--text-muted)]">{item.desc}</span>
                        </span>
                        {active && <span className="text-[10.5px] text-[var(--text-muted)]">↵</span>}
                      </button>
                    );
                  })}
              </div>
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-well)]/60 px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <span>Arrow keys to navigate, Enter to open</span>
          <span>ResearchOps v2.0</span>
        </div>
      </div>
    </div>
  );
}
