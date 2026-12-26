import Link from "next/link";
import type { MovementAction, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { can } from "@/lib/rbac";
import { assetScope } from "@/lib/scope";
import { MOVEMENT_ACTIONS, MOVEMENT_LABEL } from "@/lib/labels";
import { thaiDate, thaiDateTime } from "@/lib/thai-date";
import { parsePage } from "@/lib/params";
import { PageHeader } from "@/components/admin/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { FilterPills } from "@/components/ui/FilterPills";
import { EmptyRow } from "@/components/ui/EmptyRow";
import { DemoBadge } from "@/components/ui/StatusBadge";

export const metadata = { title: "ย้าย / ยืม / คืน" };
const PAGE = 30;

export default async function MovementsPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; page?: string }>;
}) {
  const user = await requireUser("asset:read");
  const scope = assetScope(user);
  const sp = await searchParams;
  const action = MOVEMENT_ACTIONS.includes(sp.action as MovementAction) ? (sp.action as MovementAction) : undefined;
  const page = parsePage(sp.page);
  const where: Prisma.AssetMovementWhereInput = { asset: { deletedAt: null, ...scope }, ...(action ? { action } : {}) };
  const today = new Date(new Date().toISOString().slice(0, 10));

  const [total, rows, openLoans] = await Promise.all([
    prisma.assetMovement.count({ where }),
    prisma.assetMovement.findMany({
      where,
      orderBy: { dateTime: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: {
        asset: { select: { id: true, assetCode: true, assetName: true } },
        fromLocation: { select: { locationName: true } },
        toLocation: { select: { locationName: true } },
      },
    }),
    prisma.assetMovement.findMany({
      where: { action: "BORROW", returnedAt: null, asset: { deletedAt: null, status: "BORROWED", ...scope } },
      orderBy: [{ dueDate: "asc" }],
      include: { asset: { select: { id: true, assetCode: true, assetName: true } } },
      take: 500,
    }),
  ]);
  const canWrite = can(user.role, "asset:write");

  return (
    <>
      <PageHeader
        title="ย้าย / ยืม / คืน"
        icon="bi-arrow-left-right"
        actions={
          canWrite && (
            <Link href="/admin/movements/new" className="btn btn-primary">
              <i className="bi bi-plus-lg me-1" />
              บันทึกรายการ
            </Link>
          )
        }
      />

      <div className="card mb-4">
        <div className="card-header fw-medium">
          <i className="bi bi-hourglass-split me-2" />
          ครุภัณฑ์ที่ยืมอยู่ ({openLoans.length})
        </div>
        <div className="table-responsive">
          <table className="table table-sm mb-0">
            <thead className="table-light">
              <tr>
                <th>ครุภัณฑ์</th>
                <th>ผู้ยืม</th>
                <th>วันที่ยืม</th>
                <th>กำหนดคืน</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {openLoans.map((m) => {
                const overdue = m.dueDate && m.dueDate < today;
                return (
                  <tr key={m.id} className={overdue ? "table-danger" : undefined}>
                    <td>
                      <Link href={`/admin/assets/${m.asset.id}`}>{m.asset.assetName}</Link>
                      <div className="small text-secondary">
                        <code>{m.asset.assetCode}</code>
                      </div>
                    </td>
                    <td className="small">{m.borrowerName}</td>
                    <td className="small text-nowrap">{thaiDate(m.dateTime)}</td>
                    <td className="small text-nowrap">
                      {thaiDate(m.dueDate)}
                      {overdue && <span className="badge text-bg-danger ms-1">เกินกำหนด</span>}
                    </td>
                    <td className="text-end">
                      {canWrite && (
                        <Link
                          href={`/admin/movements/new?code=${encodeURIComponent(m.asset.assetCode)}`}
                          className="btn btn-sm btn-outline-success"
                        >
                          รับคืน
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
              {openLoans.length === 0 && (
                <EmptyRow colSpan={5} className="small py-3">
                  ไม่มีรายการยืมค้าง
                </EmptyRow>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <FilterPills basePath="/admin/movements" param="action" value={action} options={MOVEMENT_ACTIONS} labels={MOVEMENT_LABEL} />
      <div className="card">
        <div className="table-responsive">
          <table className="table table-hover">
            <thead className="table-light">
              <tr>
                <th>วันเวลา</th>
                <th>ครุภัณฑ์</th>
                <th>รายการ</th>
                <th className="d-none d-md-table-cell">รายละเอียด</th>
                <th className="d-none d-lg-table-cell">ผู้บันทึก</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="small text-nowrap">{thaiDateTime(m.dateTime)}</td>
                  <td>
                    <Link href={`/admin/assets/${m.asset.id}`}>{m.asset.assetName}</Link>
                    <div className="small text-secondary">
                      <code>{m.asset.assetCode}</code>
                    </div>
                  </td>
                  <td>
                    <span className="badge text-bg-light border">{MOVEMENT_LABEL[m.action]}</span>
                    <DemoBadge show={m.isDemo} className="ms-1" />
                  </td>
                  <td className="d-none d-md-table-cell small">
                    {m.fromLocation?.locationName}
                    {m.toLocation && <> → {m.toLocation.locationName}</>}
                    {m.borrowerName && <div>ผู้ยืม: {m.borrowerName}</div>}
                    {m.note && <div className="text-secondary">{m.note}</div>}
                  </td>
                  <td className="d-none d-lg-table-cell small">{m.by}</td>
                </tr>
              ))}
              {rows.length === 0 && <EmptyRow colSpan={5}>ยังไม่มีรายการ</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mt-3">
        <Pagination page={page} total={total} pageSize={PAGE} basePath="/admin/movements" params={{ action }} />
      </div>
    </>
  );
}
