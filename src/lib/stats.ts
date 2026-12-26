import "server-only";
import type { AssetStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ASSET_STATUSES } from "@/lib/labels";
import { getSettings } from "@/lib/settings";
import { assetScope, publicAsset, type ScopeUser } from "@/lib/scope";
import { LruCache } from "@/lib/lru-cache";

export type AssetStats = Awaited<ReturnType<typeof queryStats>>;

interface StatsOpts {
  withValue: boolean;
  /** Public portal: leaves out restricted categories and their assets entirely. */
  publicOnly?: boolean;
  /** Staff dashboard: only what this user may see. */
  user?: ScopeUser;
}

async function queryStats(opts: StatsOpts) {
  const pub = opts.publicOnly ? publicAsset(await getSettings()) : {};
  const live = {
    deletedAt: null,
    ...pub,
    ...(opts.user ? assetScope(opts.user) : {}),
  };
  const [total, byStatus, categories, locations, value] = await Promise.all([
    prisma.asset.count({ where: live }),
    prisma.asset.groupBy({ by: ["status"], where: live, _count: { _all: true } }),
    prisma.assetCategory.count({ where: opts.publicOnly ? { isPublic: true } : {} }),
    prisma.assetLocation.count(),
    opts.withValue
      ? prisma.asset.aggregate({ where: { ...live, status: { notIn: ["DISPOSED", "LOST"] } }, _sum: { price: true } })
      : null,
  ]);
  const status = Object.fromEntries(ASSET_STATUSES.map((s) => [s, 0])) as Record<AssetStatus, number>;
  for (const r of byStatus) status[r.status] = r._count._all;
  return { total, status, categories, locations, value: value ? Number(value._sum.price ?? 0) : null };
}

// The anonymous landing/search pages run these 4 aggregate queries on every
// visit; a minute of staleness is fine there. Staff dashboards stay live.
const publicCache = new LruCache<AssetStats>(4, 60_000);

export function assetStats(opts: StatsOpts): Promise<AssetStats> {
  if (!opts.publicOnly) return queryStats(opts);
  return publicCache.getOrSet(`public:${opts.withValue}`, () => queryStats(opts));
}

export function invalidatePublicStats(): void {
  publicCache.clear();
}
