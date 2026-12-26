import "server-only";
import { LruCache } from "@/lib/lru-cache";

// In-memory sliding window. Correct for this deployment: a single standalone
// Node process behind nginx (no cluster). nginx adds its own limit_req too.
//
// Keys come from request input (IP, typed username), so the store is a bounded
// LRU: spraying random usernames evicts the oldest idle keys instead of growing
// the heap until PM2 restarts the process.
const MAX_KEYS = 10_000;

interface Bucket {
  hits: number[];
  /** A block for this window was already reported (log it once, not per hit). */
  reported: boolean;
}

const buckets = new LruCache<Bucket>(MAX_KEYS);

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
  /** True on the first rejected hit of a window — the moment worth auditing. */
  firstBlock: boolean;
}

export function rateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const prev = buckets.get(key);
  const hits = (prev?.hits ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    const firstBlock = !prev?.reported;
    buckets.set(key, { hits, reported: true }, windowMs);
    return { ok: false, retryAfterSec: Math.ceil((windowMs - (now - hits[0])) / 1000), firstBlock };
  }
  hits.push(now);
  buckets.set(key, { hits, reported: false }, windowMs);
  return { ok: true, retryAfterSec: 0, firstBlock: false };
}

/** Whether rateLimit() would refuse this key now, without counting a hit. */
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  return (buckets.get(key)?.hits ?? []).filter((t) => now - t < windowMs).length >= max;
}

/** Test hook. */
export function resetRateLimits(): void {
  buckets.clear();
}
