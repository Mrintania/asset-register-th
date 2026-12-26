// Query-string helpers shared by list pages, filters and pagination. Pure —
// safe in server and client components.

export type SearchParams = Record<string, string | string[] | undefined>;

/** First value of a search param, trimmed; empty → undefined. */
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

/** Hard cap on ?page=: OFFSET cost grows with the page number. */
export const MAX_PAGE = 10_000;

export function parsePage(v: string | string[] | undefined): number {
  return Math.max(1, Math.min(MAX_PAGE, Math.floor(Number(one(v))) || 1));
}

/** `?a=1&b=2` from the non-empty entries (empty string when none). */
export function toQueryString(params: Record<string, string | number | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** Page numbers to show: first, last, current ±1, with "…" for gaps. O(1) in totalPages. */
export function pageWindow(page: number, totalPages: number): (number | "…")[] {
  const keep = new Set([1, totalPages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= totalPages));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (typeof last === "number" && p - last > 1) out.push("…");
    out.push(p);
  }
  return out;
}
