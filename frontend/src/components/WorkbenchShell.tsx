"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Database,
  Menu,
  Search,
  TrendingUp,
  X,
} from "lucide-react";

import { apiGet } from "@/lib/api";
import type { Issuer, OverviewData, TabId } from "@/lib/types";
import RagCopilotView from "@/components/RagCopilotView";
import SegmentedControl from "@/components/SegmentedControl";

function ViewLoadingSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-4 px-4 py-6 sm:px-6" aria-busy="true">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="skeleton h-[180px] lg:col-span-5" />
        <div className="skeleton h-[180px] lg:col-span-7" />
      </div>
      <div className="skeleton h-[340px]" />
    </div>
  );
}

const loadSqlView = () => import("@/components/TextToSqlView");
const loadEvalView = () => import("@/components/EvalHarnessView");
const loadTraceView = () => import("@/components/TraceWaterfallView");
const loadEventView = () => import("@/components/EventStudyView");

const TextToSqlView = dynamic(loadSqlView, { loading: ViewLoadingSkeleton });
const EvalHarnessView = dynamic(loadEvalView, { loading: ViewLoadingSkeleton });
const TraceWaterfallView = dynamic(loadTraceView, { loading: ViewLoadingSkeleton });
const EventStudyView = dynamic(loadEventView, { loading: ViewLoadingSkeleton });

const RAIL_MARKET_OPTIONS = [
  { id: "ALL", label: "All" },
  { id: "US", label: "US" },
  { id: "IDX", label: "IDX" },
] as const;

interface FilingMeta {
  ticker: string;
  fiscal_period: string;
  sentiment_polarity: number;
  car_5d_pct: number;
}

interface NavItem {
  id: TabId;
  label: string;
  section: string;
  shortcut: string;
  icon: typeof Search;
}

const RESEARCH_ITEM: NavItem = {
  id: "rag",
  label: "Research",
  section: "Workbench",
  shortcut: "1",
  icon: Search,
};

const NAV_GROUPS: Array<{
  id: "governance" | "telemetry";
  title: string;
  items: NavItem[];
}> = [
  {
    id: "governance",
    title: "Governance",
    items: [
      { id: "sql", label: "SQL guard", section: "Governance", shortcut: "2", icon: Database },
      { id: "eval", label: "Evaluations", section: "Governance", shortcut: "3", icon: BarChart3 },
    ],
  },
  {
    id: "telemetry",
    title: "Telemetry",
    items: [
      { id: "traces", label: "Traces", section: "Telemetry", shortcut: "4", icon: Activity },
      { id: "event-study", label: "Event study", section: "Telemetry", shortcut: "5", icon: TrendingUp },
    ],
  },
];

const ALL_NAV: NavItem[] = [RESEARCH_ITEM, ...NAV_GROUPS.flatMap((g) => g.items)];

function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-6 w-6 shrink-0">
      <rect width="24" height="24" rx="7" fill="#09090B" />
      <path
        d="M7.5 16.5L12 7.5L16.5 16.5"
        stroke="#FFFFFF"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.5 13.5H14.5" stroke="#34D399" strokeWidth="1.75" strokeLinecap="round" />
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
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<"governance" | "telemetry", boolean>>({
    governance: true,
    telemetry: true,
  });

  const [focusedTraceId, setFocusedTraceId] = useState<string | null>(null);
  const [focusedTicker, setFocusedTicker] = useState<string | null>(null);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const match = ALL_NAV.find((n) => n.shortcut === e.key);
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

  const activeNav = ALL_NAV.find((n) => n.id === activeTab) ?? RESEARCH_ITEM;

  const preloadTab = useCallback((id: TabId) => {
    if (id === "sql") void loadSqlView();
    else if (id === "eval") void loadEvalView();
    else if (id === "traces") void loadTraceView();
    else if (id === "event-study") void loadEventView();
  }, []);

  const renderNavButton = (item: NavItem, isMobile: boolean, isTreeChild = false) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    const isCompact = collapsed && !isMobile;
    const rightText =
      item.id === "eval" && overview?.latest_eval
        ? `${overview.latest_eval.pass_rate_pct.toFixed(0)}%`
        : item.id === "traces" && overview
        ? `${overview.telemetry.total_traces}`
        : null;

    return (
      <button
        key={item.id}
        type="button"
        data-tab={item.id}
        title={isCompact ? item.label : undefined}
        aria-current={isActive ? "page" : undefined}
        onMouseEnter={() => preloadTab(item.id)}
        onFocus={() => preloadTab(item.id)}
        onClick={() => {
          setActiveTab(item.id);
          if (isMobile) setMobileMenuOpen(false);
        }}
        className={`tap-press group flex w-full items-center rounded-[8px] text-[13px] cursor-pointer ${
          isMobile ? "min-h-[42px]" : "h-8.5"
        } ${
          isCompact
            ? "justify-center px-0"
            : isTreeChild
            ? "justify-between pl-3 pr-2.5"
            : "justify-between px-2.5"
        } ${
          isActive
            ? "bg-white text-[var(--text-primary)] font-medium shadow-[var(--shadow-nav-pill)] ring-1 ring-black/[0.06]"
            : "text-[var(--text-secondary)] font-normal hover:bg-black/[0.04] hover:text-[var(--text-primary)]"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon
            className={`h-4 w-4 shrink-0 ${
              isActive
                ? "text-[var(--text-primary)]"
                : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
            }`}
            strokeWidth={1.65}
          />
          {!isCompact && <span className="truncate">{item.label}</span>}
        </span>
        {!isCompact && rightText && (
          <span
            className={`text-[11px] tabular-nums ${
              isActive ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-muted)]"
            }`}
          >
            {rightText}
          </span>
        )}
      </button>
    );
  };

  const renderSidebar = (isMobile = false) => {
    const isCompact = collapsed && !isMobile;
    return (
      <div className="flex h-full flex-col bg-[var(--bg-sidebar)]">
        {/* Brand Row + FinTrack Collapse Toggle */}
        <div
          className={`flex h-14 shrink-0 items-center ${
            isCompact ? "justify-center px-2" : "justify-between px-4"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark />
            {!isCompact && (
              <span className="truncate text-[14.5px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                ResearchOps
              </span>
            )}
          </div>
          {isMobile ? (
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="flex h-10 w-10 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-black/[0.05] cursor-pointer"
            >
              <X className="h-4.5 w-4.5" strokeWidth={1.75} />
            </button>
          ) : (
            !isCompact && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Collapse sidebar"
                className="tap-press flex h-7 w-7 items-center justify-center rounded-[7px] border border-[var(--border-subtle)] bg-white text-[var(--text-muted)] shadow-2xs hover:text-[var(--text-primary)] cursor-pointer"
              >
                <ChevronsLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )
          )}
        </div>

        {isCompact && !isMobile && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              className="tap-press flex h-7 w-7 items-center justify-center rounded-[7px] border border-[var(--border-subtle)] bg-white text-[var(--text-muted)] shadow-2xs hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ChevronsRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        )}

        {/* Tree-Indented Grouped Navigation */}
        <nav
          aria-label="Primary navigation"
          className={`shrink-0 border-b border-[var(--border-subtle)] ${
            isCompact ? "px-2.5 pb-3 pt-1 space-y-2" : "px-3 pb-3 pt-1 space-y-3"
          }`}
        >
          <div>{renderNavButton(RESEARCH_ITEM, isMobile, false)}</div>

          {NAV_GROUPS.map((group) => {
            const isOpen = openGroups[group.id];
            if (isCompact) {
              return (
                <div key={group.id} className="space-y-1 border-t border-[var(--border-subtle)] pt-2">
                  {group.items.map((item) => renderNavButton(item, isMobile, false))}
                </div>
              );
            }
            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() =>
                    setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                  }
                  aria-expanded={isOpen}
                  className="tap-press flex w-full items-center gap-1.5 rounded-[6px] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={`chevron-rot h-3 w-3 opacity-75 ${isOpen ? "rotate-0" : "-rotate-90"}`}
                    strokeWidth={1.8}
                  />
                </button>
                <div className="collapse-grid" data-open={isOpen ? "true" : "false"}>
                  <div className="collapse-inner">
                    <div className="ml-3.5 border-l border-black/[0.08] py-0.5 pl-2 space-y-0.5">
                      {group.items.map((item) => renderNavButton(item, isMobile, true))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        {/* Quiet Single-Line Issuers Index */}
        {!isCompact ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-3">
              <span className="text-[11.5px] font-medium text-[var(--text-muted)]">Issuers</span>
              <SegmentedControl
                options={RAIL_MARKET_OPTIONS}
                value={railMarket}
                onChange={setRailMarket}
                ariaLabel="Filter issuers by market"
                size="xs"
              />
            </div>

            <div key={railMarket} className="panel-enter desk-scroll flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
              {railIssuers.map((iss) => {
                const tone = latestToneByTicker[iss.ticker]?.sentiment_polarity ?? 0;
                const active = focusedTicker === iss.ticker && activeTab === "rag";
                return (
                  <button
                    key={iss.ticker}
                    type="button"
                    onClick={() => handleOpenFilingInRag(iss.ticker)}
                    className={`tap-press flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] cursor-pointer ${
                      active
                        ? "bg-white text-[var(--text-primary)] font-medium shadow-2xs ring-1 ring-black/[0.06]"
                        : "text-[var(--text-secondary)] hover:bg-black/[0.04] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="font-mono text-[12px] tracking-tight">{iss.ticker}</span>
                    <span
                      className={`text-[11.5px] font-medium tabular-nums ${
                        tone >= 0.35
                          ? "text-[var(--sem-emerald)]"
                          : tone < 0
                          ? "text-[var(--sem-red)]"
                          : "text-[var(--text-muted)]"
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
        ) : (
          <div className="flex-1" />
        )}

        {/* Minimal 1-Line Runtime Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] px-4 py-3 text-[11.5px] text-[var(--text-muted)]">
          {isCompact ? (
            <div className="flex w-full justify-center" title="Runtime online">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            </div>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                {overview?.runtime_mode === "gemini_live" ? "Gemini" : "Local"}
              </span>
              <span>
                {overview?.db_dialect === "postgresql+pgvector" ? "pgvector" : "SQLite"}
              </span>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen w-full overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Full-Height Rail Column + Viewport-Sticky Nested Scroll Sidebar */}
      <div
        className={`sidebar-rail hidden shrink-0 self-stretch border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:block ${
          collapsed ? "w-[68px]" : "w-[236px]"
        }`}
      >
        <aside className="sticky top-0 flex h-[100dvh] flex-col overflow-hidden">
          {renderSidebar(false)}
        </aside>
      </div>

      {/* Mobile & Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="backdrop-enter fixed inset-0 bg-black/25 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="drawer-enter relative z-10 h-full w-[264px] max-w-[82vw] border-r border-[var(--border-subtle)] shadow-xl">
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Crisp 56px Minimal Top Header with FinTrack Breadcrumb */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="tap-press -ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-white hover:text-[var(--text-primary)] lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" strokeWidth={1.7} />
            </button>
            <nav key={activeTab} aria-label="Breadcrumb" className="value-swap flex min-w-0 items-center gap-1.5 text-[13px]">
              <span className="hidden text-[var(--text-muted)] sm:inline">{activeNav.section}</span>
              <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]/70 sm:inline" strokeWidth={1.7} />
              <h1 className="truncate font-medium tracking-[-0.01em] text-[var(--text-primary)]">
                {activeNav.label}
              </h1>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-3 text-[12px] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--sem-emerald)]" strokeWidth={1.8} />
              <span className="tabular-nums">
                {overview ? `${overview.corpus.filings} filings indexed` : "24 filings indexed"}
              </span>
            </span>
          </div>
        </header>

        {apiError && (
          <div className="border-b border-red-200 bg-red-50 px-6 py-2.5 flex items-center justify-between gap-3 text-[12.5px] text-red-700">
            <span>Connection error: {apiError}</span>
            <button
              type="button"
              onClick={refreshOverview}
              className="btn-secondary px-3 py-1 text-[12px] font-medium"
            >
              Retry
            </button>
          </div>
        )}

        <main key={activeTab} className="view-enter flex min-w-0 flex-1 flex-col">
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
