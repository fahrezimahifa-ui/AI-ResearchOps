export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL !== undefined
    ? process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "")
    : "http://127.0.0.1:8002";

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { cache: "no-store" });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(txt || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(txt || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function exportUrl(dataset: "financials" | "event_study" | "eval_cases" | "traces"): string {
  return `${API_BASE}/api/exports/${dataset}.csv`;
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
