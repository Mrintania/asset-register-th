import Link from "next/link";
import type { MaintenanceStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { can } from "@/lib/rbac";
import { assetScope } from "@/lib/scope";
import { MAINTENANCE_STATUSES, MAINTENANCE_STATUS_LABEL, MAINTENANCE_TYPE_LABEL } from "@/lib/labels";
import { parsePage } from "@/lib/params";
import { money, thaiDate } from "@/lib/thai-date";
import { PageHeader } from "@/components/admin/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { FilterPills } from "@/components/ui/FilterPills";
import { EmptyRow } from "@/components/ui/EmptyRow";
import { DemoBadge, MaintenanceStatusBadge } from "@/components/ui/StatusBadge";

export const metadata = { title: "ซ่อมบำรุง" };
const PAGE = 30;

export default async function MaintenancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const user = await requireUser("asset:read");
  const sp = await searchParams;
  const status = MAINTENANCE_STATUSES.includes(sp.status as MaintenanceStatus)
    ? (sp.status as MaintenanceStatus)
    : undefined;
  const page = parsePage(sp.page);
  const where: Prisma.AssetMaintenanceWhereInput = {
    asset: { deletedAt: null, ...assetScope(user) },
    ...(status ? { status } : {}),
  };
  const [total, rows, sum] = await Promise.all([
    prisma.assetMaintenance.count({ where }),
    prisma.assetMaintenance.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { asset: { select: { id: true, assetCode: true, assetName: true } } },
    }),
    prisma.assetMaintenance.aggregate({ where, _sum: { cost: true } }),
  ]);
  const canWrite = can(user.role, "asset:write");

  return (
    <>
      <PageHeader
        title="ซ่อมบำรุง"
        icon="bi-tools"
        subtitle={`${total} รายการ · ค่าใช้จ่ายรวม ${money(sum._sum.cost)} บาท`}
        actions={
          canWrite && (
            <Link href="/admin/maintenance/new" className="btn btn-primary">
              <i className="bi bi-plus-lg me-1" />
              แจ้งซ่อม
            </Link>
          )
        }
      />
      <FilterPills
        basePath="/admin/maintenance"
        param="status"
        value={status}
        options={MAINTENANCE_STATUSES}
        labels={MAINTENANCE_STATUS_LABEL}
      />
      <div className="card">
        <div className="table-responsive">
          <table className="table table-hover">
            <thead className="table-light">
              <tr>
                <th>วันที่</th>
                <th>ครุภัณฑ์</th>
                <th className="d-none d-md-table-cell">อาการ</th>
                <th className="text-end d-none d-sm-table-cell">ค่าใช้จ่าย</th>
                <th>สถานะ</th>
                {canWrite && <th />}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="small text-nowrap">{thaiDate(m.startDate ?? m.createdAt)}</td>
                  <td>
                    <Link href={`/admin/assets/${m.asset.id}`}>{m.asset.assetName}</Link>
                    <div className="small text-secondary">
                      <code>{m.asset.assetCode}</code> · {MAINTENANCE_TYPE_LABEL[m.type]}
                    </div>
                  </td>
                  <td className="d-none d-md-table-cell small">
                    {m.detail}
                    {m.vendor && <div className="text-secondary">{m.vendor}</div>}
                  </td>
                  <td className="text-end small d-none d-sm-table-cell">{money(m.cost)}</td>
                  <td>
                    <MaintenanceStatusBadge status={m.status} />
                    <DemoBadge show={m.isDemo} className="ms-1" />
                  </td>
                  {canWrite && (
                    <td className="text-end">
                      <Link href={`/admin/maintenance/${m.id}`} className="btn btn-sm btn-outline-primary" aria-label="แก้ไข" title="แก้ไข">
                        <i className="bi bi-pencil" />
                      </Link>
                    </td>
                  )}
                </tr>
              ))}
              {rows.length === 0 && <EmptyRow colSpan={6}>ยังไม่มีงานซ่อม</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mt-3">
        <Pagination page={page} total={total} pageSize={PAGE} basePath="/admin/maintenance" params={{ status }} />
      </div>
    </>
  );
}
