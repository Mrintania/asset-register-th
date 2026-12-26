import { afterEach, describe, expect, it, vi } from "vitest";
import { LruCache } from "@/lib/lru-cache";
import { rateLimit, resetRateLimits } from "@/lib/rate-limit";
import { pageWindow, parsePage, toQueryString, MAX_PAGE } from "@/lib/params";
import { BusyError, mapLimit, Semaphore } from "@/lib/async";

afterEach(() => {
  vi.useRealTimers();
  resetRateLimits();
});

describe("LruCache", () => {
  it("never holds more than maxEntries and evicts the least recently used", () => {
    const c = new LruCache<number>(3);
    c.set("a", 1);
    c.set("b", 2);
    c.set("c", 3);
    c.get("a"); // a is now most recent
    c.set("d", 4);
    expect(c.size).toBe(3);
    expect(c.get("b")).toBeUndefined();
    expect(c.get("a")).toBe(1);
  });
  it("expires entries after their TTL", () => {
    vi.useFakeTimers();
    const c = new LruCache<string>(10, 1_000);
    c.set("k", "v");
    vi.advanceTimersByTime(999);
    expect(c.get("k")).toBe("v");
    vi.advanceTimersByTime(2);
    expect(c.get("k")).toBeUndefined();
    expect(c.size).toBe(0);
  });
  it("getOrSet loads once while cached", async () => {
    const c = new LruCache<number>(10);
    const load = vi.fn(async () => 42);
    expect(await c.getOrSet("x", load)).toBe(42);
    expect(await c.getOrSet("x", load)).toBe(42);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("rateLimit", () => {
  it("blocks after max hits and reports the first block only once", () => {
    for (let i = 0; i < 3; i++) expect(rateLimit("t", 3, 60_000).ok).toBe(true);
    const first = rateLimit("t", 3, 60_000);
    expect(first).toMatchObject({ ok: false, firstBlock: true });
    expect(first.retryAfterSec).toBeGreaterThan(0);
    expect(rateLimit("t", 3, 60_000)).toMatchObject({ ok: false, firstBlock: false });
  });
  it("frees the window after it elapses", () => {
    vi.useFakeTimers();
    rateLimit("w", 1, 1_000);
    expect(rateLimit("w", 1, 1_000).ok).toBe(false);
    vi.advanceTimersByTime(1_001);
    expect(rateLimit("w", 1, 1_000).ok).toBe(true);
  });
  it("stays bounded when keys are sprayed (no unbounded Map growth)", () => {
    for (let i = 0; i < 25_000; i++) rateLimit(`spray:${i}`, 5, 60_000);
    // The newest key is still tracked; memory is capped by the LRU (10k keys).
    expect(rateLimit("spray:24999", 1, 60_000).ok).toBe(false);
    expect(rateLimit("spray:0", 1, 60_000).ok).toBe(true); // evicted → fresh
  });
});

describe("params", () => {
  it("parsePage clamps junk, negatives and huge values", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("-5")).toBe(1);
    expect(parsePage("2.7")).toBe(2);
    expect(parsePage(["3", "9"])).toBe(3);
    expect(parsePage("99999999")).toBe(MAX_PAGE);
  });
  it("toQueryString drops empty values and encodes", () => {
    expect(toQueryString({ q: "a b&c", status: undefined, page: 2, x: "" })).toBe("?q=a+b%26c&page=2");
    expect(toQueryString({})).toBe("");
  });
  it("pageWindow keeps first/last/current±1 with gaps", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(1, 5)).toEqual([1, 2, "…", 5]);
    expect(pageWindow(4, 5)).toEqual([1, "…", 3, 4, 5]);
    expect(pageWindow(50, 100)).toEqual([1, "…", 49, 50, 51, "…", 100]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("async helpers", () => {
  it("mapLimit keeps order and never exceeds the limit", async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      peak = Math.max(peak, ++inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(peak).toBe(3);
  });
  it("Semaphore runs one at a time and rejects when the queue is full", async () => {
    const sem = new Semaphore(1, 1);
    let release!: () => void;
    const first = sem.run(() => new Promise<void>((r) => (release = r)));
    const second = sem.run(async () => "second");
    await expect(sem.run(async () => "third")).rejects.toBeInstanceOf(BusyError);
    release();
    await first;
    expect(await second).toBe("second");
    expect(await sem.run(async () => "again")).toBe("again");
  });
});
