import "server-only";
import type { Prisma, Role } from "@prisma/client";
import { isSectionScoped } from "@/lib/rbac";

// ─── Row-level scope ────────────────────────────────────────────────────────
// Capabilities (lib/rbac.ts) say WHAT a user may do; these filters say WHICH
// rows. Every staff query that reads or writes assets — or rows hanging off an
// asset (movements, repairs, reports, labels, photos) — must AND one of these
// in. A SECTION user sees only their own section's assets; one without a
// section sees nothing at all.

export interface ScopeUser {
  role: Role;
  sectionId: string | null;
}

/** Assets the public portal may show at all: not in a restricted category. */
export const PUBLIC_ASSET = { category: { isPublic: true } } satisfies Prisma.AssetWhereInput;

const NOTHING = { in: [] as string[] };

/** WHERE fragment limiting assets to what this staff user may see. */
export function assetScope(user: ScopeUser): Prisma.AssetWhereInput {
  if (!isSectionScoped(user.role)) return {};
  return { locationId: user.sectionId ?? NOTHING };
}

/** Same scope for the section (location) table: pick-lists, names in report headers. */
export function sectionScope(user: ScopeUser): Prisma.AssetLocationWhereInput {
  if (!isSectionScoped(user.role)) return {};
  return { id: user.sectionId ?? NOTHING };
}

/**
 * Public pages (asset detail, verify) opened by anyone: anonymous visitors see
 * public categories only; a signed-in user additionally sees what their staff
 * scope allows — all assets, or a section officer's own section.
 */
export function viewerAssetScope(viewer: ScopeUser | null): Prisma.AssetWhereInput {
  if (!viewer) return PUBLIC_ASSET;
  if (!isSectionScoped(viewer.role)) return {};
  return { OR: [PUBLIC_ASSET, assetScope(viewer)] };
}
