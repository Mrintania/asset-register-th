import { getTerms } from "@/lib/settings";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { can } from "@/lib/rbac";
import { assetSelect, assetWhere, filterParams, filterQuery, PAGE_SIZE, parseFilters } from "@/lib/asset-query";
import { money, thaiDate } from "@/lib/thai-date";
import { PageHeader } from "@/components/admin/PageHeader";
import { AssetFilterBar } from "@/components/assets/AssetFilterBar";
import { AssetThumb } from "@/components/assets/AssetThumb";
import { DemoBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyRow } from "@/components/ui/EmptyRow";
import { Pagination } from "@/components/ui/Pagination";
import { loadFormOptions } from "@/lib/master-data";

export const metadata = { title: "ทะเบียนครุภัณฑ์" };

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTerms();
  const user = await requireUser("asset:read");
  const f = parseFilters(await searchParams);
  const where = assetWhere(f, { user });
  const [total, rows, sum, opts] = await Promise.all([
    prisma.asset.count({ where }),
    prisma.asset.findMany({
      where,
      select: assetSelect(),
      orderBy: [{ updatedAt: "desc" }],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.asset.aggregate({ where, _sum: { price: true } }),
    loadFormOptions(user),
  ]);

  return (
    <>
      <PageHeader
        title="ทะเบียนครุภัณฑ์"
        icon="bi-box-seam"
        subtitle={
          <>
            พบ {total.toLocaleString("th-TH")} รายการ · มูลค่ารวม {money(sum._sum.price)} บาท
          </>
        }
        actions={
          <>
            <Link href={`/admin/reports${filterQuery(f)}`} className="btn btn-outline-secondary">
              <i className="bi bi-printer me-1" />
              รายงาน
            </Link>
            {can(user.role, "asset:write") && (
              <>
                <Link href="/admin/assets/import" className="btn btn-outline-primary">
                  <i className="bi bi-file-earmark-arrow-up me-1" />
                  นำเข้า (CSV)
                </Link>
                <Link href="/admin/assets/new" className="btn btn-primary">
                  <i className="bi bi-plus-lg me-1" />
                  เพิ่มครุภัณฑ์
                </Link>
              </>
            )}
          </>
        }
      />
      <AssetFilterBar basePath="/admin/assets" filters={f} categories={opts.categories} locations={opts.locations} />
      <div className="card">
        <div className="table-responsive">
          <table className="table table-hover">
            <thead className="table-light">
              <tr>
                <th style={{ width: 72 }}>รูป</th>
                <th>{t.assetCode} / รายการ</th>
                <th className="d-none d-xl-table-cell">ยี่ห้อ / รุ่น</th>
                <th className="d-none d-md-table-cell">{t.section}</th>
                <th className="d-none d-lg-table-cell text-end">ราคา</th>
                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/admin/assets/${a.id}`}>
                      <AssetThumb
                        thumbFileName={a.thumbFileName}
                        icon={a.category.icon}
                        color={a.category.color}
                        alt={a.assetName}
                      />
                    </Link>
                  </td>
                  <td>
                    <Link href={`/admin/assets/${a.id}`} className="fw-medium text-decoration-none">
                      {a.assetName}
                    </Link>
                    <DemoBadge show={a.isDemo} />
                    <div className="small text-secondary">
                      <code>{a.assetCode}</code> · {a.category.categoryName}
                      {!a.category.isPublic && <i className="bi bi-lock-fill ms-1" title="ไม่แสดงใน Public Portal" />}
                      {a.requisitionUnit && <> · {a.requisitionUnit}</>}
                      {a.acquisitionDate && <> · ได้มา {thaiDate(a.acquisitionDate)}</>}
                    </div>
                  </td>
                  <td className="d-none d-xl-table-cell small">{[a.brand, a.model].filter(Boolean).join(" / ") || "-"}</td>
                  <td className="d-none d-md-table-cell small">{a.location.locationName}</td>
                  <td className="d-none d-lg-table-cell text-end small">{money(a.price)}</td>
                  <td>
                    <StatusBadge status={a.status} />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <EmptyRow colSpan={6} icon="bi-inbox" className="py-5">
                  ไม่พบครุภัณฑ์ตามเงื่อนไข
                </EmptyRow>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mt-3">
        <Pagination page={f.page} total={total} pageSize={PAGE_SIZE} basePath="/admin/assets" params={filterParams(f)} />
      </div>
    </>
  );
}
