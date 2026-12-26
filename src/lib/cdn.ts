import "server-only";

// Cloudflare caches public photos at the edge (s-maxage in /api/files). When a
// photo stops being public, its old URLs are purged so the edge copy goes
// too. Optional: without CLOUDFLARE_ZONE_ID + CLOUDFLARE_API_TOKEN (a token
// scoped to "Zone → Cache Purge" only) this is a no-op and edge copies expire
// within s-maxage on their own. Best-effort: failures are logged, never thrown.
const API = "https://api.cloudflare.com/client/v4/zones";
const BATCH = 30; // purge-by-URL limit per request

export async function purgeCdn(paths: string[]): Promise<void> {
  const zone = process.env.CLOUDFLARE_ZONE_ID ?? "";
  const token = process.env.CLOUDFLARE_API_TOKEN ?? "";
  const base = (process.env.BASE_URL ?? "").replace(/\/+$/, "");
  if (!paths.length || !/^[a-f0-9]{32}$/.test(zone) || !token || !base.startsWith("https://")) return;
  const urls = [...new Set(paths)].map((p) => `${base}${p}`);
  for (let i = 0; i < urls.length; i += BATCH) {
    try {
      const res = await fetch(`${API}/${zone}/purge_cache`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ files: urls.slice(i, i + BATCH) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) console.error("[cdn] purge failed", res.status);
    } catch (e) {
      console.error("[cdn] purge failed", e instanceof Error ? e.message : e);
    }
  }
}
