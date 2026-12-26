import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { LruCache } from "@/lib/lru-cache";
import { purgeCdn } from "@/lib/cdn";
import { renameStoredImage } from "@/lib/storage";
import { flag, getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage-url";

/**
 * Who may fetch a stored photo:
 *  - "public": a live asset in a public category uses it
 *  - "staff":  only restricted, deleted or no assets use it (deny by default),
 *              or the public portal is closed
 *
 * A list page requests ~20 thumbnails at once, so verdicts are cached briefly.
 * Writes that can change a verdict (asset edit/delete, category visibility)
 * call invalidateFileAccess().
 */
export type FileAccess = "public" | "staff";

const verdicts = new LruCache<FileAccess>(5_000, 30_000);

export function fileAccess(name: string): Promise<FileAccess> {
  return verdicts.getOrSet(name, async () => {
    if (!flag((await getSettings()).publicPortal)) return "staff";
    const live = await prisma.asset.count({
      where: {
        OR: [{ imageFileName: name }, { thumbFileName: name }],
        deletedAt: null,
        category: { isPublic: true },
      },
    });
    return live > 0 ? "public" : "staff";
  });
}

export function invalidateFileAccess(): void {
  verdicts.clear();
}

/** Public URL paths of stored photo files (for CDN purges). */
export const filePaths = (...names: (string | null | undefined)[]) =>
  names.map((n) => fileUrl(n)).filter((u): u is string => !!u);

/**
 * Photos that just stopped being public (category made restricted, asset
 * moved into one, or soft-deleted): rename them so every previously cached
 * URL 404s at the origin, then purge those URLs from Cloudflare. Per asset,
 * a failure is logged and the rest continue — the access check in
 * fileAccess() already refuses the old names to anonymous visitors.
 */
export async function hideAssetPhotos(where: Prisma.AssetWhereInput): Promise<number> {
  const assets = await prisma.asset.findMany({
    where: { AND: [where, { imageFileName: { not: null } }] },
    select: { id: true, assetCode: true, imageFileName: true, thumbFileName: true },
  });
  const purge: string[] = [];
  let moved = 0;
  for (const a of assets) {
    try {
      const ok = await renameStoredImage(a.assetCode, a, async (next) => {
        // Only if the photo wasn't replaced meanwhile; otherwise roll back.
        const { count } = await prisma.asset.updateMany({
          where: { id: a.id, imageFileName: a.imageFileName, thumbFileName: a.thumbFileName },
          data: next,
        });
        if (count !== 1) throw new Error("photo changed concurrently");
      });
      if (ok) {
        moved++;
        purge.push(...filePaths(a.imageFileName, a.thumbFileName));
      }
    } catch (e) {
      console.error("[photos] could not re-key photo of asset", a.id, e instanceof Error ? e.message : e);
    }
  }
  invalidateFileAccess();
  await purgeCdn(purge);
  return moved;
}
