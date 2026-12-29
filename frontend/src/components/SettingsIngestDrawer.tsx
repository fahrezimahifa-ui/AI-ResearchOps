"use client";

import { KeyRound, Loader2, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiDelete, apiPost, getSessionGeminiKey, setSessionGeminiKey } from "@/lib/api";
import type { FilingListItem } from "@/lib/types";
import SegmentedControl from "@/components/SegmentedControl";

interface SettingsIngestDrawerProps {
  open: boolean;
  initialSection: "byok" | "ingest";
  filings: FilingListItem[];
  onClose: () => void;
  onCorpusChanged: () => void;
  onNotify: (tone: "success" | "error" | "info", msg: string) => void;
}

const SECTION_OPTS = [
  { id: "byok", label: "BYOK AI Key" },
  { id: "ingest", label: "Add Filing (BYOD)" },
] as const;

export default function SettingsIngestDrawer({
  open,
  initialSection,
  filings,
  onClose,
  onCorpusChanged,
  onNotify,
}: SettingsIngestDrawerProps) {
  const [section, setSection] = useState<"byok" | "ingest">(initialSection);
  const [keyDraft, setKeyDraft] = useState("");
  const [hasKey, setHasKey] = useState(false);

  // BYOD Filing state
  const [ticker, setTicker] = useState("ACME");
  const [company, setCompany] = useState("Acme Industrial Tech");
  const [market, setMarket] = useState<"US" | "IDX">("US");
  const [period, setPeriod] = useState("FY2025");
  const [title, setTitle] = useState("Custom Investor Memo");
  const [content, setContent] = useState("");
  const [edgarUrl, setEdgarUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setSection(initialSection);
      const saved = getSessionGeminiKey();
      setKeyDraft(saved);
      setHasKey(Boolean(saved));
    }
  }, [open, initialSection]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const byodFilings = filings.filter((f) => f.source && f.source !== "seed");

  const handleSaveKey = () => {
    setSessionGeminiKey(keyDraft);
    const active = Boolean(keyDraft.trim());
    setHasKey(active);
    onNotify("success", active ? "Session Gemini key stored in browser memory only." : "Cleared session Gemini key; reverted to local deterministic mode.");
    onCorpusChanged();
  };

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiPost<{ filing_id: string; chunks_created: number; sentiment_polarity: number }>(
        "/api/filings/ingest",
        {
          ticker: ticker.trim().toUpperCase(),
          company_name: company.trim(),
          market,
          sector: "Uploaded",
          fiscal_period: period.trim(),
          title: title.trim(),
          content: content.trim(),
        }
      );
      onNotify("success", `Indexed ${res.filing_id} (${res.chunks_created} chunks, tone ${res.sentiment_polarity >= 0 ? "+" : ""}${res.sentiment_polarity.toFixed(2)}).`);
      setContent("");
      onCorpusChanged();
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Could not ingest filing.");
    } finally {
      setBusy(false);
    }
  };

  const handleEdgar = async () => {
    if (!edgarUrl.trim()) return;
    setBusy(true);
    try {
      const res = await apiPost<{ filing_id: string; chunks_created: number }>(
        "/api/filings/ingest-url",
        {
          url: edgarUrl.trim(),
          ticker: ticker.trim().toUpperCase(),
          company_name: company.trim(),
          fiscal_period: period.trim(),
          title: title.trim(),
        }
      );
      onNotify("success", `Fetched & indexed SEC filing ${res.filing_id} (${res.chunks_created} chunks).`);
      setEdgarUrl("");
      onCorpusChanged();
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "SEC EDGAR fetch blocked or failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (fid: string) => {
    try {
      await apiDelete(`/api/filings/${encodeURIComponent(fid)}`);
      onNotify("info", `Deleted ${fid} and refreshed retrieval index.`);
      onCorpusChanged();
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Delete failed.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Settings and BYOK">
      <div className="backdrop-enter fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="drawer-enter-right relative z-10 flex h-full w-full max-w-[460px] flex-col border-l border-[var(--border-subtle)] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex items-center gap-2">
            {section === "byok" ? (
              <KeyRound className="h-4 w-4 text-[var(--text-primary)]" strokeWidth={1.75} />
            ) : (
              <Upload className="h-4 w-4 text-[var(--text-primary)]" strokeWidth={1.75} />
            )}
            <h2 className="text-[14.5px] font-medium text-[var(--text-primary)]">Settings &amp; corpus</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings drawer"
            className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[var(--text-muted)] hover:bg-[var(--bg-well)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[var(--border-subtle)] px-6 py-3">
          <SegmentedControl
            options={SECTION_OPTS}
            value={section}
            onChange={setSection}
            ariaLabel="Settings section"
            size="xs"
          />
        </div>

        <div className="desk-scroll flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {section === "byok" ? (
            <div className="space-y-4">
              <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                <div className="mb-1 flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--sem-emerald)]" />
                  Zero-key boot + session-only BYOK
                </div>
                ResearchOps runs fully offline with deterministic retrieval and grounding. Optionally enter a Gemini API key to upgrade synthesis to <code className="font-mono text-[11px] text-[var(--text-primary)]">gemini-2.5-flash</code>. Keys stay in browser <code className="font-mono text-[11px] text-[var(--text-primary)]">sessionStorage</code>, travel over <code className="font-mono text-[11px] text-[var(--text-primary)]">X-Gemini-Api-Key</code>, and are never logged or persisted server-side.
              </div>

              <div className="space-y-2">
                <label htmlFor="byok-key-input" className="block text-[12px] font-medium text-[var(--text-secondary)]">
                  Gemini API key (optional)
                </label>
                <input
                  id="byok-key-input"
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="AIza..."
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-white px-3 font-mono text-[12px]"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={handleSaveKey} className="btn-primary h-9 flex-1 text-[12.5px] font-medium">
                    Save to session
                  </button>
                  {hasKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setKeyDraft("");
                        setSessionGeminiKey("");
                        setHasKey(false);
                        onNotify("info", "Cleared session Gemini key.");
                        onCorpusChanged();
                      }}
                      className="btn-secondary h-9 px-3 text-[12.5px] font-medium"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <form onSubmit={handleIngest} className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                  <label className="space-y-1">
                    <span className="text-[var(--text-muted)]">Ticker</span>
                    <input value={ticker} onChange={(e) => setTicker(e.target.value)} className="h-9 w-full rounded-[8px] border border-[var(--border-subtle)] px-2.5 font-mono" required />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-muted)]">Period</span>
                    <input value={period} onChange={(e) => setPeriod(e.target.value)} className="h-9 w-full rounded-[8px] border border-[var(--border-subtle)] px-2.5" required />
                  </label>
                  <label className="col-span-2 space-y-1">
                    <span className="text-[var(--text-muted)]">Company name</span>
                    <input value={company} onChange={(e) => setCompany(e.target.value)} className="h-9 w-full rounded-[8px] border border-[var(--border-subtle)] px-2.5" required />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-muted)]">Market</span>
                    <select value={market} onChange={(e) => setMarket(e.target.value as "US" | "IDX")} className="h-9 w-full rounded-[8px] border border-[var(--border-subtle)] bg-white px-2.5">
                      <option value="US">US</option>
                      <option value="IDX">IDX</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-muted)]">Document title</span>
                    <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-9 w-full rounded-[8px] border border-[var(--border-subtle)] px-2.5" required />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[var(--text-muted)]">Filing prose (.txt / .md)</span>
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="text-[11.5px] font-medium text-[var(--text-primary)] underline cursor-pointer"
                    >
                      Load file
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".txt,.md,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const r = new FileReader();
                        r.onload = () => setContent(String(r.result || ""));
                        r.readAsText(f);
                        e.target.value = "";
                      }}
                    />
                  </div>
                  <textarea
                    rows={5}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="# MD&A&#10;Paste earnings call transcript, 10-K excerpt, or memo (min 60 chars)..."
                    className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-well)] p-3 text-[12px] leading-relaxed"
                    required
                  />
                </div>

                <button type="submit" disabled={busy || content.trim().length < 60} className="btn-primary inline-flex h-9 w-full items-center justify-center gap-1.5 text-[12.5px] font-medium">
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  Chunk, score tone &amp; index
                </button>
              </form>

              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
                <div className="text-[12px] font-medium text-[var(--text-primary)]">Fetch SEC EDGAR URL (HTTPS allowlisted)</div>
                <div className="flex gap-2">
                  <input
                    value={edgarUrl}
                    onChange={(e) => setEdgarUrl(e.target.value)}
                    placeholder="https://www.sec.gov/Archives/edgar/..."
                    className="h-9 min-w-0 flex-1 rounded-[8px] border border-[var(--border-subtle)] px-2.5 text-[12px]"
                  />
                  <button type="button" disabled={busy || !edgarUrl.trim()} onClick={handleEdgar} className="btn-secondary h-9 px-3 text-[12px] font-medium">
                    Fetch
                  </button>
                </div>
              </div>

              {byodFilings.length > 0 && (
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
                  <div className="text-[12px] font-medium text-[var(--text-primary)]">Uploaded BYOD filings ({byodFilings.length})</div>
                  <div className="space-y-1.5">
                    {byodFilings.map((f) => (
                      <div key={f.filing_id} className="flex items-center justify-between gap-2 rounded-[8px] bg-[var(--bg-well)] px-3 py-2 text-[12px]">
                        <div className="min-w-0">
                          <span className="font-mono font-medium text-[var(--text-primary)]">{f.ticker}</span>{" "}
                          <span className="truncate text-[var(--text-secondary)]">{f.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDelete(f.filing_id)}
                          aria-label={`Delete ${f.filing_id}`}
                          className="text-[var(--text-muted)] hover:text-[var(--sem-red)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
