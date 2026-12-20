"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Database,
  Menu,
  Search,
  TrendingUp,
  X,
} from "lucide-react";

import { apiGet } from "@/lib/api";
import type { Issuer, OverviewData, TabId } from "@/lib/types";
import RagCopilotView from "@/components/RagCopilotView";
import TextToSqlView from "@/components/TextToSqlView";
import EvalHarnessView from "@/components/EvalHarnessView";
import TraceWaterfallView from "@/components/TraceWaterfallView";
import EventStudyView from "@/components/EventStudyView";

interface FilingMeta {
  ticker: string;
  fiscal_period: string;
  sentiment_polarity: number;
  car_5d_pct: number;
}

const NAV_ITEMS: {
  id: TabId;
  label: string;
  shortcut: string;
  icon: typeof Search;
}[] = [
  { id: "rag", label: "Research", shortcut: "1", icon: Search },
  { id: "sql", label: "SQL Guard", shortcut: "2", icon: Database },
  { id: "eval", label: "Evaluations", shortcut: "3", icon: BarChart3 },
  { id: "traces", label: "Traces", shortcut: "4", icon: Activity },
  { id: "event-study", label: "Event Study", shortcut: "5", icon: TrendingUp },
];

const TITLES: Record<TabId, string> = {
  rag: "Research",
  sql: "SQL Guard",
  eval: "Evaluations",
  traces: "Traces",
  "event-study": "Event Study",
};

function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-5 w-5 shrink-0">
      <rect width="24" height="24" rx="6" fill="#09090B" />
      <path d="M7.5 16.5L12 7.5L16.5 16.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.5 13.5H14.5" stroke="#A1A1AA" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export default function WorkbenchShell() {
  const [activeTab, setActiveTab] = useState<TabId>("rag");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [issuers, setIssuers] = useState<Issuer[]>([]);
  const [latestToneByTicker, setLatestToneByTicker] = useState<Record<string, FilingMeta>>({});
  const [railMarket, setRailMarket] = useState<"ALL" | "US" | "IDX">("ALL");
  const [apiError, setApiError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [focusedTraceId, setFocusedTraceId] = useState<string | null>(null);
  const [focusedTicker, setFocusedTicker] = useState<string | null>(null);

  const navBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ y: number; h: number; ready: boolean }>({
    y: 0,
    h: 34,
    ready: false,
  });

  const refreshOverview = useCallback(async () => {
    try {
      const [ov, fil] = await Promise.all([
        apiGet<OverviewData>("/api/overview"),
        apiGet<{ issuers: Issuer[]; filings: FilingMeta[] }>("/api/filings"),
      ]);
      setOverview(ov);
      setIssuers(fil.issuers);
      const toneMap: Record<string, FilingMeta> = {};
      for (const f of fil.filings) {
        if (!toneMap[f.ticker] || f.fiscal_period === "FY2025") {
          toneMap[f.ticker] = f;
        }
      }
      setLatestToneByTicker(toneMap);
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Could not connect to API on port 8002.");
    }
  }, []);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  useLayoutEffect(() => {
    const el = navBtnRefs.current[activeTab];
    if (!el) return;
    setIndicator((prev) => ({ y: el.offsetTop, h: el.offsetHeight, ready: prev.ready }));
    const raf = requestAnimationFrame(() => {
      setIndicator((prev) => ({ ...prev, ready: true }));
    });
    return () => cancelAnimationFrame(raf);
  }, [activeTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const match = NAV_ITEMS.find((n) => n.shortcut === e.key);
      if (match) {
        e.preventDefault();
        setActiveTab(match.id);
      }
      if (e.key === "Escape" && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const handleInspectTrace = useCallback((traceId: string) => {
    setFocusedTraceId(traceId);
    setActiveTab("traces");
  }, []);

  const handleOpenFilingInRag = useCallback((ticker: string) => {
    setFocusedTicker(ticker);
    setActiveTab("rag");
    setMobileMenuOpen(false);
  }, []);

  const railIssuers = useMemo(
    () => issuers.filter((i) => (railMarket === "ALL" ? true : i.market === railMarket)),
    [issuers, railMarket]
  );

  const renderSidebar = (isMobile = false) => (
    <div className="flex h-full flex-col">
      {/* Minimal Brand Header */}
      <div className="flex h-12 items-center justify-between px-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <span className="text-[14px] font-semibold tracking-tight text-zinc-950">
            ResearchOps
          </span>
        </div>
        {isMobile && (
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/70 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Single-Line Linear/Vercel Nav */}
      <div className="px-2.5 pt-1 pb-3 shrink-0">
        <nav aria-label="Primary navigation" className="relative space-y-0.5">
          {!isMobile && (
            <div
              aria-hidden="true"
              data-ready={indicator.ready ? "true" : "false"}
              className="nav-pill pointer-events-none absolute left-0 right-0 rounded-lg bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-zinc-200/90"
              style={{
                height: `${indicator.h}px`,
                transform: `translateY(${indicator.y}px)`,
              }}
            />
          )}

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const rightText =
              item.id === "eval" && overview?.latest_eval
                ? `${overview.latest_eval.pass_rate_pct.toFixed(0)}%`
                : item.id === "traces" && overview
                ? `${overview.telemetry.total_traces}`
                : null;

            return (
              <button
                key={item.id}
                ref={
                  !isMobile
                    ? (node) => {
                        navBtnRefs.current[item.id] = node;
                      }
                    : undefined
                }
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  if (isMobile) setMobileMenuOpen(false);
                }}
                className={`relative z-10 flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] cursor-pointer transition-colors duration-150 ${
                  isMobile && isActive
                    ? "bg-white text-zinc-950 font-medium ring-1 ring-zinc-200"
                    : isActive
                    ? "text-zinc-950 font-medium"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? "text-zinc-950" : "text-zinc-400"}`}
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {rightText && (
                  <span className="text-[11px] tabular-nums text-zinc-400 font-normal">
                    {rightText}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Quiet Single-Line Issuers Index */}
      <div className="flex-1 min-h-0 flex flex-col border-t border-zinc-200/80">
        <div className="px-4 pt-3 pb-1.5 flex items-center justify-between shrink-0">
          <span className="text-[11px] font-medium text-zinc-400">Issuers</span>
          <div className="flex items-center gap-2 text-[11px]">
            {(["ALL", "US", "IDX"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setRailMarket(m)}
                className={`cursor-pointer transition-colors ${
                  railMarket === m
                    ? "text-zinc-950 font-medium"
                    : "text-zinc-400 hover:text-zinc-700"
                }`}
              >
                {m === "ALL" ? "All" : m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto desk-scroll px-2 pb-3 space-y-0.5">
          {railIssuers.map((iss) => {
            const tone = latestToneByTicker[iss.ticker]?.sentiment_polarity ?? 0;
            const active = focusedTicker === iss.ticker && activeTab === "rag";
            return (
              <button
                key={iss.ticker}
                type="button"
                onClick={() => handleOpenFilingInRag(iss.ticker)}
                className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer ${
                  active
                    ? "bg-zinc-200/70 text-zinc-950 font-medium"
                    : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-950"
                }`}
              >
                <span className="font-mono text-[12px] tracking-tight">{iss.ticker}</span>
                <span
                  className={`text-[11.5px] tabular-nums font-medium ${
                    tone >= 0.35
                      ? "text-emerald-600"
                      : tone < 0
                      ? "text-red-600"
                      : "text-zinc-400"
                  }`}
                >
                  {tone >= 0 ? "+" : ""}
                  {tone.toFixed(2)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Minimal 1-Line Runtime Footer */}
      <div className="border-t border-zinc-200/80 px-4 py-3 flex items-center justify-between text-[11.5px] text-zinc-500 shrink-0">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          {overview?.runtime_mode === "gemini_live" ? "Gemini" : "Local"}
        </span>
        <span>
          {overview?.db_dialect === "postgresql+pgvector" ? "pgvector" : "SQLite"}
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full flex bg-canvas text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[224px] shrink-0 sticky top-0 h-screen border-r border-zinc-200 bg-sidebar">
        {renderSidebar(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/25 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full bg-sidebar border-r border-zinc-200 shadow-xl">
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col bg-canvas">
        {/* Crisp 48px Top Header Bar (Zero Redundant Subtitles or Metric Soup) */}
        <header className="sticky top-0 z-30 h-12 border-b border-zinc-200 bg-white/90 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 cursor-pointer"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <h1 className="text-[15px] font-semibold tracking-tight text-zinc-950 truncate">
              {TITLES[activeTab]}
            </h1>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span className="tabular-nums">
                {overview ? `${overview.corpus.filings} filings indexed` : "Syncing…"}
              </span>
            </span>
          </div>
        </header>

        {apiError && (
          <div className="border-b border-red-200 bg-red-50 px-6 py-2.5 flex items-center justify-between gap-3 text-xs text-red-700">
            <span>Connection error: {apiError}</span>
            <button
              type="button"
              onClick={refreshOverview}
              className="rounded-md border border-red-200 bg-white px-2.5 py-1 font-medium hover:bg-red-50 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <main key={activeTab} className="view-enter flex-1 flex flex-col min-w-0">
          {activeTab === "rag" && (
            <RagCopilotView
              issuers={issuers}
              initialTicker={focusedTicker}
              onClearInitialTicker={() => setFocusedTicker(null)}
              onInspectTrace={handleInspectTrace}
              onDataMutated={refreshOverview}
            />
          )}
          {activeTab === "sql" && (
            <TextToSqlView
              onInspectTrace={handleInspectTrace}
              onDataMutated={refreshOverview}
            />
          )}
          {activeTab === "eval" && (
            <EvalHarnessView
              onInspectTrace={handleInspectTrace}
              onDataMutated={refreshOverview}
            />
          )}
          {activeTab === "traces" && (
            <TraceWaterfallView initialTraceId={focusedTraceId} />
          )}
          {activeTab === "event-study" && (
            <EventStudyView onOpenInRag={handleOpenFilingInRag} />
          )}
        </main>
      </div>
    </div>
  );
}
