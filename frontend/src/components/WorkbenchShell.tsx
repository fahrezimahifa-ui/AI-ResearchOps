"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Database,
  ExternalLink,
  Menu,
  Search,
  Settings2,
  TrendingUp,
  X,
} from "lucide-react";

import { apiGet, FINPULSE_URL, LEDGERGUARD_URL } from "@/lib/api";
import type { FilingListItem, Issuer, OverviewData, TabId } from "@/lib/types";
import RagCopilotView from "@/components/RagCopilotView";
import SegmentedControl from "@/components/SegmentedControl";
import { useSlidingNavIndicator } from "@/components/MotionPrimitives";
import CommandPalette from "@/components/CommandPalette";
import SettingsIngestDrawer from "@/components/SettingsIngestDrawer";
import FilingReaderDrawer from "@/components/FilingReaderDrawer";
import ToastHost, { type ToastItem } from "@/components/ToastHost";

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

const VALID_TABS = new Set<TabId>(["rag", "sql", "eval", "traces", "event-study"]);

interface NavItem {
  id: TabId;
  label: string;
  section: string;
  shortcut: string;
  icon: typeof Search;
}

const RESEARCH_ITEM: NavItem = { id: "rag", label: "Research", section: "Workbench", shortcut: "1", icon: Search };

const NAV_GROUPS: Array<{ id: "governance" | "telemetry"; title: string; items: NavItem[] }> = [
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
      <path d="M7.5 16.5L12 7.5L16.5 16.5" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.5 13.5H14.5" stroke="#34D399" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export default function WorkbenchShell() {
  const [activeTab, setActiveTab] = useState<TabId>("rag");
  const [mountedTabs, setMountedTabs] = useState<Set<TabId>>(() => new Set(["rag"]));
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [issuers, setIssuers] = useState<Issuer[]>([]);
  const [filings, setFilings] = useState<FilingListItem[]>([]);
  const [latestToneByTicker, setLatestToneByTicker] = useState<Record<string, FilingListItem>>({});
  const [railMarket, setRailMarket] = useState<"ALL" | "US" | "IDX">("ALL");
  const [apiError, setApiError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<"governance" | "telemetry", boolean>>({
    governance: true,
    telemetry: true,
  });
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const navIndicator = useSlidingNavIndicator(
    desktopNavRef,
    `${activeTab}-${collapsed}-${openGroups.governance}-${openGroups.telemetry}`
  );

  const [focusedTraceId, setFocusedTraceId] = useState<string | null>(null);
  const [focusedTicker, setFocusedTicker] = useState<string | null>(null);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"byok" | "ingest">("byok");
  const [readerTarget, setReaderTarget] = useState<{ filingId: string; chunkId?: string } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((tone: ToastItem["tone"], message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 999);
    setToasts((prev) => [...prev.slice(-2), { id, tone, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3800);
  }, []);

  const selectTab = useCallback((id: TabId) => {
    setActiveTab(id);
    setMountedTabs((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", id);
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = new URLSearchParams(window.location.search).get("tab") as TabId | null;
    if (raw && VALID_TABS.has(raw)) {
      selectTab(raw);
    }
  }, [selectTab]);

  const refreshOverview = useCallback(async () => {
    try {
      const [ov, fil] = await Promise.all([
        apiGet<OverviewData>("/api/overview"),
        apiGet<{ issuers: Issuer[]; filings: FilingListItem[] }>("/api/filings"),
      ]);
      setOverview(ov);
      setIssuers(fil.issuers);
      setFilings(fil.filings);
      const toneMap: Record<string, FilingListItem> = {};
      for (const f of fil.filings) {
        if (!toneMap[f.ticker] || f.fiscal_period === "FY2025") toneMap[f.ticker] = f;
      }
      setLatestToneByTicker(toneMap);
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Could not connect to API on port 8002.");
    }
  }, []);

  useEffect(() => {
    void refreshOverview();
  }, [refreshOverview]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdkOpen((v) => !v);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
      const match = ALL_NAV.find((n) => n.shortcut === e.key);
      if (match) {
        e.preventDefault();
        selectTab(match.id);
      }
      if (e.key === "Escape" && mobileMenuOpen) setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen, selectTab]);

  const handleInspectTrace = useCallback(
    (traceId: string) => {
      setFocusedTraceId(traceId);
      selectTab("traces");
    },
    [selectTab]
  );

  const handleOpenFilingInRag = useCallback(
    (ticker: string) => {
      setFocusedTicker(ticker);
      selectTab("rag");
      setMobileMenuOpen(false);
    },
    [selectTab]
  );

  const handleDebugInResearch = useCallback(
    (prompt: string) => {
      selectTab("rag");
      notify("info", `Switched to Research to inspect: ${prompt.slice(0, 60)}`);
    },
    [selectTab, notify]
  );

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
        data-nav-active={!isMobile && isActive ? "true" : undefined}
        title={isCompact ? item.label : undefined}
        aria-current={isActive ? "page" : undefined}
        onMouseEnter={() => preloadTab(item.id)}
        onFocus={() => preloadTab(item.id)}
        onClick={() => {
          selectTab(item.id);
          if (isMobile) setMobileMenuOpen(false);
        }}
        className={`tap-press group relative z-10 flex w-full items-center rounded-[8px] text-[13px] cursor-pointer ${
          isMobile ? "min-h-[42px]" : "h-8.5"
        } ${
          isCompact ? "justify-center px-0" : isTreeChild ? "justify-between pl-3 pr-2.5" : "justify-between px-2.5"
        } ${
          isActive
            ? isMobile
              ? "bg-white text-[var(--text-primary)] font-medium shadow-[var(--shadow-nav-pill)] ring-1 ring-black/[0.06]"
              : "text-[var(--text-primary)] font-medium"
            : "text-[var(--text-secondary)] font-normal hover:bg-black/[0.04] hover:text-[var(--text-primary)]"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-[var(--text-primary)]" : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"}`} strokeWidth={1.65} />
          {!isCompact && <span className="truncate">{item.label}</span>}
        </span>
        {!isCompact && rightText && (
          <span className={`text-[11px] tabular-nums ${isActive ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-muted)]"}`}>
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
        <div className={`flex h-14 shrink-0 items-center ${isCompact ? "justify-center px-2" : "justify-between px-4"}`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark />
            {!isCompact && (
              <span className="truncate text-[14.5px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">ResearchOps</span>
            )}
          </div>
          {isMobile ? (
            <button type="button" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-black/[0.05] cursor-pointer">
              <X className="h-4.5 w-4.5" strokeWidth={1.75} />
            </button>
          ) : (
            !isCompact && (
              <button type="button" onClick={() => setCollapsed(true)} aria-label="Collapse sidebar" className="tap-press flex h-7 w-7 items-center justify-center rounded-[7px] border border-[var(--border-subtle)] bg-white text-[var(--text-muted)] shadow-2xs hover:text-[var(--text-primary)] cursor-pointer">
                <ChevronsLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )
          )}
        </div>

        {isCompact && !isMobile && (
          <div className="flex justify-center pb-2">
            <button type="button" onClick={() => setCollapsed(false)} aria-label="Expand sidebar" className="tap-press flex h-7 w-7 items-center justify-center rounded-[7px] border border-[var(--border-subtle)] bg-white text-[var(--text-muted)] shadow-2xs hover:text-[var(--text-primary)] cursor-pointer">
              <ChevronsRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        )}

        <nav
          ref={!isMobile ? desktopNavRef : undefined}
          aria-label="Primary navigation"
          className={`relative flex shrink-0 flex-col border-b border-[var(--border-subtle)] ${isCompact ? "px-2.5 pb-3 pt-1 gap-2" : "px-3 pb-3 pt-1 gap-3"}`}
        >
          {!isMobile && navIndicator.height > 0 && (
            <span
              aria-hidden="true"
              data-ready={navIndicator.ready ? "true" : "false"}
              className="nav-indicator pointer-events-none absolute top-0 left-0 z-0 rounded-[8px] bg-white shadow-[var(--shadow-nav-pill)] ring-1 ring-black/[0.06]"
              style={{
                width: `${navIndicator.width}px`,
                height: `${navIndicator.height}px`,
                transform: `translate3d(${navIndicator.left}px, ${navIndicator.top}px, 0)`,
              }}
            />
          )}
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
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))}
                  aria-expanded={isOpen}
                  className="tap-press flex w-full items-center gap-1.5 rounded-[6px] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <span>{group.title}</span>
                  <ChevronDown className={`chevron-rot h-3 w-3 opacity-75 ${isOpen ? "rotate-0" : "-rotate-90"}`} strokeWidth={1.8} />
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

        {!isCompact ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center justify-between px-4 pb-1 pt-3">
              <span className="text-[11.5px] font-medium text-[var(--text-muted)]">Issuers</span>
              <SegmentedControl options={RAIL_MARKET_OPTIONS} value={railMarket} onChange={setRailMarket} ariaLabel="Filter issuers by market" size="xs" />
            </div>
            <div className="flex shrink-0 items-center justify-between px-4 pb-1.5 text-[10px] font-medium text-[var(--text-muted)]/80">
              <span>Ticker</span>
              <span title="Loughran-McDonald sentiment polarity (-1 negative to +1 positive)">LM tone</span>
            </div>
            <div key={railMarket} className="panel-enter desk-scroll flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
              {railIssuers.map((iss) => {
                const tone = latestToneByTicker[iss.ticker]?.sentiment_polarity ?? 0;
                const active = focusedTicker === iss.ticker && activeTab === "rag";
                return (
                  <button
                    key={iss.ticker}
                    type="button"
                    title={`${iss.company_name} — LM filing tone ${tone >= 0 ? "+" : ""}${tone.toFixed(2)}`}
                    onClick={() => handleOpenFilingInRag(iss.ticker)}
                    className={`tap-press flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] cursor-pointer ${
                      active ? "bg-white text-[var(--text-primary)] font-medium shadow-2xs ring-1 ring-black/[0.06]" : "text-[var(--text-secondary)] hover:bg-black/[0.04] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="font-mono text-[12px] tracking-tight">{iss.ticker}</span>
                    <span className={`text-[11.5px] font-medium tabular-nums ${tone >= 0.35 ? "text-[var(--sem-emerald)]" : tone < 0 ? "text-[var(--sem-red)]" : "text-[var(--text-muted)]"}`}>
                      {tone >= 0 ? "+" : ""}{tone.toFixed(2)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1" />
        )}

        {(FINPULSE_URL || LEDGERGUARD_URL) && !isCompact && (
          <div className="flex flex-col gap-1 border-t border-[var(--border-subtle)] px-3 py-2 text-[11.5px]">
            {FINPULSE_URL && (
              <a href={FINPULSE_URL} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-[6px] px-2 py-1 text-[var(--text-secondary)] hover:bg-black/[0.04]">
                <span>FinPulse-OS</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {LEDGERGUARD_URL && (
              <a href={LEDGERGUARD_URL} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-[6px] px-2 py-1 text-[var(--text-secondary)] hover:bg-black/[0.04]">
                <span>LedgerGuard</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}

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
              <span>{overview?.db_dialect === "postgresql+pgvector" ? "pgvector" : "SQLite"}</span>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen w-full overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className={`sidebar-rail hidden shrink-0 self-stretch border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:block ${collapsed ? "w-[68px]" : "w-[236px]"}`}>
        <aside className="sticky top-0 flex h-[100dvh] flex-col overflow-hidden">{renderSidebar(false)}</aside>
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="backdrop-enter fixed inset-0 bg-black/25 backdrop-blur-[1px]" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
          <aside className="drawer-enter relative z-10 h-full w-[264px] max-w-[82vw] border-r border-[var(--border-subtle)] shadow-xl">{renderSidebar(true)}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="tap-press -ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-white hover:text-[var(--text-primary)] lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" strokeWidth={1.7} />
            </button>
            <nav key={activeTab} aria-label="Breadcrumb" className="value-swap flex min-w-0 items-center gap-1.5 text-[13px]">
              <span className="hidden text-[var(--text-muted)] sm:inline">{activeNav.section}</span>
              <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]/70 sm:inline" strokeWidth={1.7} />
              <h1 className="truncate font-medium tracking-[-0.01em] text-[var(--text-primary)]">{activeNav.label}</h1>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 pr-1 text-[12px] text-[var(--text-secondary)] md:inline-flex">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--sem-emerald)]" strokeWidth={1.8} />
              <span className="tabular-nums">{overview ? `${overview.corpus.filings} filings` : "24 filings"}</span>
            </span>
            <button
              type="button"
              onClick={() => setCmdkOpen(true)}
              aria-label="Open command palette"
              className="btn-secondary inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] text-[var(--text-secondary)]"
            >
              <Search className="h-3.5 w-3.5" strokeWidth={1.7} />
              <kbd className="hidden rounded-[4px] bg-[var(--bg-well)] px-1 font-mono text-[10px] sm:inline">⌘K</kbd>
            </button>
            <button
              type="button"
              onClick={() => {
                setSettingsSection("byok");
                setSettingsOpen(true);
              }}
              aria-label="Open Settings and BYOK"
              className="btn-secondary inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] font-medium"
            >
              <Settings2 className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </header>

        {apiError && (
          <div className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-6 py-2.5 text-[12.5px] text-red-700">
            <span>Connection error: {apiError}</span>
            <button type="button" onClick={() => void refreshOverview()} className="btn-secondary px-3 py-1 text-[12px] font-medium">Retry</button>
          </div>
        )}

        {/* Preserved Tab State: keep visited views mounted via CSS hidden (zero duplicate trace spam!) */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className={activeTab === "rag" ? "view-enter flex flex-1 flex-col" : "hidden"}>
            <RagCopilotView
              issuers={issuers}
              initialTicker={focusedTicker}
              onClearInitialTicker={() => setFocusedTicker(null)}
              onInspectTrace={handleInspectTrace}
              onOpenFilingReader={(fid, cid) => setReaderTarget({ filingId: fid, chunkId: cid })}
              onDataMutated={() => void refreshOverview()}
              onNotify={notify}
            />
          </div>
          {mountedTabs.has("sql") && (
            <div className={activeTab === "sql" ? "view-enter" : "hidden"}>
              <TextToSqlView onInspectTrace={handleInspectTrace} onDataMutated={() => void refreshOverview()} onNotify={notify} />
            </div>
          )}
          {mountedTabs.has("eval") && (
            <div className={activeTab === "eval" ? "view-enter" : "hidden"}>
              <EvalHarnessView
                onInspectTrace={handleInspectTrace}
                onDebugInResearch={handleDebugInResearch}
                onDataMutated={() => void refreshOverview()}
                onNotify={notify}
              />
            </div>
          )}
          {mountedTabs.has("traces") && (
            <div className={activeTab === "traces" ? "view-enter" : "hidden"}>
              <TraceWaterfallView initialTraceId={focusedTraceId} onNotify={notify} />
            </div>
          )}
          {mountedTabs.has("event-study") && (
            <div className={activeTab === "event-study" ? "view-enter" : "hidden"}>
              <EventStudyView onOpenInRag={handleOpenFilingInRag} />
            </div>
          )}
        </main>
      </div>

      <CommandPalette
        open={cmdkOpen}
        onClose={() => setCmdkOpen(false)}
        issuers={issuers}
        onNavigate={selectTab}
        onOpenTicker={handleOpenFilingInRag}
        onOpenSettings={(sec) => {
          setSettingsSection(sec);
          setSettingsOpen(true);
        }}
        onRefresh={() => void refreshOverview()}
      />
      <SettingsIngestDrawer
        open={settingsOpen}
        initialSection={settingsSection}
        filings={filings}
        onClose={() => setSettingsOpen(false)}
        onCorpusChanged={() => void refreshOverview()}
        onNotify={notify}
      />
      <FilingReaderDrawer
        filingId={readerTarget?.filingId ?? null}
        highlightChunkId={readerTarget?.chunkId ?? null}
        onClose={() => setReaderTarget(null)}
      />
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
