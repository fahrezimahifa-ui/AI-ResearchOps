"use client";

import { CheckCircle2, Info, X, XCircle } from "lucide-react";

export interface ToastItem {
  id: number;
  tone: "success" | "error" | "info";
  message: string;
}

export default function ToastHost({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[340px] max-w-[92vw] flex-col gap-2"
    >
      {toasts.map((t) => {
        const Icon = t.tone === "success" ? CheckCircle2 : t.tone === "error" ? XCircle : Info;
        const iconColor =
          t.tone === "success"
            ? "text-[var(--sem-emerald)]"
            : t.tone === "error"
            ? "text-[var(--sem-red)]"
            : "text-[var(--sem-blue)]";
        return (
          <div
            key={t.id}
            className="panel-enter pointer-events-auto flex items-start gap-2.5 rounded-[10px] border border-[var(--border-strong)] bg-white px-3.5 py-2.5 text-[12.5px] text-[var(--text-primary)] shadow-lg"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} strokeWidth={1.8} />
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
