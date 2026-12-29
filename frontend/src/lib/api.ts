export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL !== undefined
    ? process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "")
    : "http://127.0.0.1:8002";

export const FINPULSE_URL = (process.env.NEXT_PUBLIC_FINPULSE_URL ?? "").trim();
export const LEDGERGUARD_URL = (process.env.NEXT_PUBLIC_LEDGERGUARD_URL ?? "").trim();

const BYOK_SESSION_KEY = "airesearchops_gemini_key";

export function getSessionGeminiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.sessionStorage.getItem(BYOK_SESSION_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function setSessionGeminiKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = key.trim();
    if (cleaned) window.sessionStorage.setItem(BYOK_SESSION_KEY, cleaned);
    else window.sessionStorage.removeItem(BYOK_SESSION_KEY);
  } catch {
    /* ignore storage errors */
  }
}

function buildHeaders(extra?: HeadersInit): Headers {
  const h = new Headers(extra);
  const byok = getSessionGeminiKey();
  if (byok) h.set("X-Gemini-Api-Key", byok);
  return h;
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
    headers: buildHeaders(),
    signal,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(txt || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function apiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: buildHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(txt || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "DELETE",
    headers: buildHeaders(),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(txt || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function consumeSsePost<T>(
  path: string,
  body: unknown,
  handlers: {
    onEvent?: (event: string, data: Record<string, unknown>) => void;
    signal?: AbortSignal;
  }
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: buildHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
    signal: handlers.signal,
  });
  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => "");
    throw new Error(txt || `Stream failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let donePayload: T | null = null;
  let streamError: string | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const frames = buf.split("\n\n");
    buf = frames.pop() ?? "";
    for (const frame of frames) {
      let evName = "message";
      let dataLine = "";
      for (const ln of frame.split("\n")) {
        if (ln.startsWith("event:")) evName = ln.slice(6).trim();
        else if (ln.startsWith("data:")) dataLine += ln.slice(5).trim();
      }
      if (!dataLine) continue;
      const parsed = JSON.parse(dataLine) as Record<string, unknown>;
      if (evName === "done") donePayload = parsed as T;
      else if (evName === "error") streamError = String(parsed.detail || "Stream error");
      else handlers.onEvent?.(evName, parsed);
    }
  }

  if (streamError) throw new Error(streamError);
  if (donePayload === null) throw new Error("Stream ended before completion.");
  return donePayload;
}

export function exportUrl(
  dataset: "financials" | "event_study" | "eval_cases" | "traces",
  params?: { market?: string; window?: string }
): string {
  const qs = new URLSearchParams();
  if (params?.market) qs.set("market", params.market);
  if (params?.window) qs.set("window", params.window);
  const s = qs.toString();
  return `${API_BASE}/api/exports/${dataset}.csv${s ? `?${s}` : ""}`;
}

export function csvSafeCell(value: unknown): string {
  const s = value == null ? "" : String(value);
  const needsQuote = /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(?:\.\d+)?$/.test(s);
  const safe = needsQuote ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadTextFile(filename: string, content: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function fmtMs(val: number | null | undefined): string {
  if (val == null || Number.isNaN(val)) return "—";
  if (val < 1) return `${val.toFixed(2)} ms`;
  return `${val.toFixed(1)} ms`;
}

export function fmtPct(val: number | null | undefined, digits = 2, signed = false): string {
  if (val == null || Number.isNaN(val)) return "—";
  const prefix = signed && val > 0 ? "+" : "";
  return `${prefix}${val.toFixed(digits)}%`;
}

export function fmtNum(val: string | number | null | undefined): string {
  if (val == null) return "—";
  if (typeof val === "number") {
    if (Number.isInteger(val)) return val.toLocaleString("en-US");
    return val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return val;
}

export function fmtCell(col: string, val: string | number | null | undefined): string {
  if (val == null) return "—";
  if (typeof val !== "number") return String(val);
  const c = col.toLowerCase();
  if (c.includes("year")) return String(Math.trunc(val));
  if (c.includes("count") || c.includes("words") || c.includes("page")) {
    return Math.trunc(val).toLocaleString("en-US");
  }
  if (c.includes("polarity")) {
    return `${val >= 0 ? "+" : ""}${val.toFixed(3)}`;
  }
  return val.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
