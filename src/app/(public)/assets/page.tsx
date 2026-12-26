import { requirePortal } from "@/lib/portal";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getSettings, getTerms } from "@/lib/settings";
import { assetSelect, assetWhere, filterParams, PAGE_SIZE, parseFilters } from "@/lib/asset-query";
import { assetStats } from "@/lib/stats";
import { AssetFilterBar } from "@/components/assets/AssetFilterBar";
import { AssetThumb } from "@/components/assets/AssetThumb";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Pagination } from "@/components/ui/Pagination";
import { StatCard } from "@/components/ui/StatCard";

export const metadata = { title: "ค้นหาครุภัณฑ์" };

// Read-only (SRS §5.2): no add/edit/delete/upload/move controls on this page.
export default async function PublicAssets({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePortal("/admin/assets");
  const settings = await getSettings();
  const t = await getTerms();
  const f = parseFilters(await searchParams);
  const where = assetWhere(f, { publicView: settings });
  const [total, rows, categories, locations, s] = await Promise.all([
    prisma.asset.count({ where }),
    prisma.asset.findMany({
      where,
      select: assetSelect(settings),
      orderBy: { assetCode: "asc" },
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.assetCategory.findMany({
      where: { isPublic: true },
      orderBy: { categoryName: "asc" },
      select: { id: true, categoryName: true },
    }),
    prisma.assetLocation.findMany({ orderBy: { locationName: "asc" }, select: { id: true, locationName: true } }),
    assetStats({ withValue: false, publicOnly: true }),
  ]);
  const showResp = settings.publicShowResponsible === "true";
  const searchHint = [`${t.assetCode} ชื่อ ยี่ห้อ รุ่น หน่วยที่เบิก`, settings.publicShowSerial === "true" && "S/N", showResp && "ผู้รับผิดชอบ"]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="container py-4">
      <h1 className="h3 mb-3">
        <i className="bi bi-search me-2 text-primary" />
        ค้นหาครุภัณฑ์
      </h1>
      <div className="row g-3 mb-4">
        <div className="col-6 col-lg-3">
          <StatCard label="ทั้งหมด" value={s.total.toLocaleString("th-TH")} icon="bi-box-seam" />
        </div>
        <div className="col-6 col-lg-3">
          <StatCard label="ใช้งานปกติ" value={s.status.ACTIVE} icon="bi-check-circle" variant="success" />
        </div>
        <div className="col-6 col-lg-3">
          <StatCard label="ยืม / ซ่อม" value={s.status.BORROWED + s.status.IN_REPAIR} icon="bi-arrow-repeat" variant="warning" />
        </div>
        <div className="col-6 col-lg-3">
          <StatCard label={`หมวด / ${t.section}`} value={`${s.categories} / ${s.locations}`} icon="bi-diagram-3" variant="info" />
        </div>
      </div>
      <AssetFilterBar basePath="/assets" filters={f} categories={categories} locations={locations} searchHint={searchHint} />
      <div className="small text-secondary mb-2">พบ {total.toLocaleString("th-TH")} รายการ</div>

      <div className="card">
        <ul className="list-group list-group-flush">
          {rows.map((a) => (
            <li key={a.id} className="list-group-item">
              <Link href={`/assets/${a.id}`} className="d-flex gap-3 align-items-center text-decoration-none text-body">
                <AssetThumb thumbFileName={a.thumbFileName} icon={a.category.icon} color={a.category.color} alt={a.assetName} />
                <div className="flex-grow-1 min-w-0">
                  <div className="fw-medium text-truncate">{a.assetName}</div>
                  <div className="small text-secondary text-truncate">
                    <code>{a.assetCode}</code> · {a.category.categoryName} · {a.location.locationName}
                    {[a.brand, a.model].some(Boolean) && <> · {[a.brand, a.model].filter(Boolean).join(" ")}</>}
                  </div>
                  {showResp && a.responsiblePerson && (
                    <div className="small text-secondary text-truncate">
                      <i className="bi bi-person me-1" />
                      {a.responsiblePerson}
                    </div>
                  )}
                </div>
                <StatusBadge status={a.status} />
              </Link>
            </li>
          ))}
          {rows.length === 0 && (
            <li className="list-group-item text-center text-secondary py-5">
              <i className="bi bi-inbox fs-2 d-block mb-2" />
              ไม่พบครุภัณฑ์ตามเงื่อนไข
            </li>
          )}
        </ul>
      </div>
      <div className="mt-3">
        <Pagination page={f.page} total={total} pageSize={PAGE_SIZE} basePath="/assets" params={filterParams(f)} />
      </div>
    </div>
  );
}
