import "server-only";
import type { AssetStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ASSET_STATUSES } from "@/lib/labels";
import { one, parsePage, toQueryString, type SearchParams } from "@/lib/params";
import { assetScope, publicAsset, type ScopeUser } from "@/lib/scope";
import type { Settings } from "@/lib/settings";

export const PAGE_SIZE = 20;

export interface AssetFilters {
  q?: string;
  status?: AssetStatus;
  category?: string;
  location?: string;
  page: number;
}

export function parseFilters(sp: SearchParams): AssetFilters {
  const status = one(sp.status) as AssetStatus | undefined;
  return {
    q: one(sp.q)?.slice(0, 100),
    status: status && ASSET_STATUSES.includes(status) ? status : undefined,
    category: one(sp.category)?.slice(0, 40),
    location: one(sp.location)?.slice(0, 40),
    page: parsePage(sp.page),
  };
}

/** Query-string form of the filters (for links, exports, pagination). */
export function filterParams(f: AssetFilters): Record<string, string | undefined> {
  return { q: f.q, status: f.status, category: f.category, location: f.location };
}

/** `?q=…&status=…` for links to reports/exports with the same filters. */
export const filterQuery = (f: AssetFilters) => toQueryString(filterParams(f));

/**
 * Staff lookup by requisition number or QR verification code (movement and
 * repair entry pages), within the user's scope. Returns only what those pages
 * render.
 */
export function findAssetByCode(code: string, user: ScopeUser) {
  const c = code.trim().slice(0, 64);
  return prisma.asset.findFirst({
    where: { AND: [{ deletedAt: null, OR: [{ assetCode: c }, { verificationCode: c.toUpperCase() }] }, assetScope(user)] },
    select: {
      id: true,
      assetCode: true,
      assetName: true,
      status: true,
      locationId: true,
      thumbFileName: true,
      category: { select: { icon: true, color: true } },
      location: { select: { locationName: true } },
    },
  });
}

/**
 * Shared WHERE for admin + public lists. Staff lists pass `user` so a section
 * officer only ever matches their own section. In the public view, fields
 * hidden by settings are also excluded from search — otherwise the search box
 * becomes an oracle for values the page refuses to display.
 */
export function assetWhere(
  f: AssetFilters,
  opts: { publicView: Settings } | { user: ScopeUser },
): Prisma.AssetWhereInput {
  const pub = "publicView" in opts ? opts.publicView : undefined;
  const and: Prisma.AssetWhereInput[] = [{ deletedAt: null }, "user" in opts ? assetScope(opts.user) : publicAsset(opts.publicView)];
  if (f.status) and.push({ status: f.status });
  if (f.category) and.push({ categoryId: f.category });
  if (f.location) and.push({ locationId: f.location });
  if (f.q) {
    const or: Prisma.AssetWhereInput[] = [
      { assetCode: { contains: f.q } },
      { assetName: { contains: f.q } },
      { requisitionUnit: { contains: f.q } },
      { brand: { contains: f.q } },
      { model: { contains: f.q } },
    ];
    if (!pub || pub.publicShowSerial === "true") or.push({ serialNumber: { contains: f.q } });
    if (!pub || pub.publicShowResponsible === "true") or.push({ responsiblePerson: { contains: f.q } });
    if (!pub) or.push({ requisitionNo: { contains: f.q } });
    and.push({ OR: or });
  }
  return { AND: and };
}

/** Columns a list/detail needs, minus anything the public must not see. */
export function assetSelect(publicView?: Settings) {
  const show = (k: keyof Settings) => !publicView || publicView[k] === "true";
  return {
    id: true,
    assetCode: true,
    assetName: true,
    brand: true,
    model: true,
    serialNumber: show("publicShowSerial"),
    requisitionUnit: true,
    acquisitionDate: true,
    fiscalYear: true,
    price: show("publicShowPrice"),
    fundingSource: show("publicShowFunding"),
    responsiblePerson: show("publicShowResponsible"),
    status: true,
    condition: true,
    imageFileName: true,
    thumbFileName: true,
    note: !publicView,
    verificationCode: true,
    isDemo: true,
    updatedAt: true,
    category: { select: { id: true, categoryName: true, icon: true, color: true, isPublic: true } },
    location: { select: { id: true, locationName: true, building: true, room: true } },
  } satisfies Prisma.AssetSelect;
}
