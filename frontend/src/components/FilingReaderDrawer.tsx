"use client";

import { BookOpen, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";
import type { FilingChunksResponse } from "@/lib/types";

interface FilingReaderDrawerProps {
  filingId: string | null;
  highlightChunkId?: string | null;
  onClose: () => void;
}

export default function FilingReaderDrawer({
  filingId,
  highlightChunkId,
  onClose,
}: FilingReaderDrawerProps) {
  const [data, setData] = useState<FilingChunksResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!filingId) return;
    let active = true;
    setLoading(true);
    setError(null);
    apiGet<FilingChunksResponse>(`/api/filings/${encodeURIComponent(filingId)}/chunks`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Could not load filing.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filingId]);

  useEffect(() => {
    if (!filingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filingId, onClose]);

  if (!filingId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Full filing reader">
      <div className="backdrop-enter fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="drawer-enter-right relative z-10 flex h-full w-full max-w-[560px] flex-col border-l border-[var(--border-subtle)] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <BookOpen className="h-4 w-4 shrink-0 text-[var(--text-primary)]" strokeWidth={1.75} />
            <div className="min-w-0">
              <h2 className="truncate text-[14.5px] font-medium text-[var(--text-primary)]">
                {data ? `${data.ticker} ${data.fiscal_period}` : "Filing reader"}
              </h2>
              <p className="truncate text-[11.5px] text-[var(--text-muted)]">
                {data ? data.title : filingId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filing reader"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-[var(--text-muted)] hover:bg-[var(--bg-well)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="desk-scroll flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-[13px] text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading full filing chunks...
            </div>
          ) : error ? (
            <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">
              {error}
            </div>
          ) : data ? (
            data.chunks.map((c) => {
              const highlighted = c.chunk_id === highlightChunkId;
              return (
                <article
                  key={c.chunk_id}
                  className={`rounded-[12px] border p-4 ${
                    highlighted
                      ? "border-[var(--text-primary)] bg-[var(--bg-well)]"
                      : "border-[var(--border-subtle)] bg-white"
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {c.section}
                    </span>
                    <span className="font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                      Page {c.page_number}
                    </span>
                  </div>
                  <p className="text-[13.5px] leading-[1.72] text-[var(--text-secondary)]">
                    {c.content}
                  </p>
                </article>
              );
            })
          ) : null}
        </div>
      </aside>
    </div>
  );
}
