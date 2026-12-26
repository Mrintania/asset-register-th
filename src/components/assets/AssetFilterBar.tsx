import { getTerms } from "@/lib/settings";
import Link from "next/link";
import type { AssetFilters } from "@/lib/asset-query";
import { ASSET_STATUSES, STATUS_LABEL } from "@/lib/labels";

/** Plain GET form — filters live in the URL, work without JS, and are shareable. */
export async function AssetFilterBar({
  basePath,
  filters,
  categories,
  locations,
  searchHint,
}: {
  basePath: string;
  filters: AssetFilters;
  categories: { id: string; categoryName: string }[];
  locations: { id: string; locationName: string }[];
  searchHint?: string;
}) {
  const t = await getTerms();
  const active = !!(filters.q || filters.status || filters.category || filters.location);
  return (
    <form method="get" action={basePath} className="filters card card-body mb-3">
      <div className="row g-2 align-items-end">
        <div className="col-12 col-lg-4">
          <label className="form-label small mb-1" htmlFor="q">
            ค้นหา
          </label>
          <div className="input-group">
            <span className="input-group-text">
              <i className="bi bi-search" />
            </span>
            <input id="q" name="q" className="form-control" placeholder={searchHint ?? `${t.assetCode} ชื่อ ยี่ห้อ รุ่น หน่วยที่เบิก S/N ผู้รับผิดชอบ`} defaultValue={filters.q ?? ""} />
          </div>
        </div>
        <div className="col-6 col-md-4 col-lg-2">
          <label className="form-label small mb-1" htmlFor="status">
            สถานะ
          </label>
          <select id="status" name="status" className="form-select" defaultValue={filters.status ?? ""}>
            <option value="">ทั้งหมด</option>
            {ASSET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="col-6 col-md-4 col-lg-2">
          <label className="form-label small mb-1" htmlFor="category">
            หมวดหมู่
          </label>
          <select id="category" name="category" className="form-select" defaultValue={filters.category ?? ""}>
            <option value="">ทั้งหมด</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.categoryName}
              </option>
            ))}
          </select>
        </div>
        <div className="col-12 col-md-4 col-lg-2">
          <label className="form-label small mb-1" htmlFor="location">
            {t.section}
          </label>
          <select id="location" name="location" className="form-select" defaultValue={filters.location ?? ""}>
            <option value="">ทั้งหมด</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.locationName}
              </option>
            ))}
          </select>
        </div>
        <div className="col-12 col-lg-2 d-flex gap-2">
          <button className="btn btn-primary flex-grow-1" type="submit">
            <i className="bi bi-funnel me-1" />
            กรอง
          </button>
          {active && (
            <Link href={basePath} className="btn btn-light" title="ล้างตัวกรอง" aria-label="ล้างตัวกรอง">
              <i className="bi bi-x-lg" />
            </Link>
          )}
        </div>
      </div>
    </form>
  );
}
