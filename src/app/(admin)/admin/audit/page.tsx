import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { thaiDateTime } from "@/lib/thai-date";
import { ENTITY_TYPES } from "@/lib/audit";
import { parsePage } from "@/lib/params";
import { PageHeader } from "@/components/admin/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyRow } from "@/components/ui/EmptyRow";
import { DemoBadge } from "@/components/ui/StatusBadge";

export const metadata = { title: "ประวัติการใช้งานระบบ" };
const PAGE = 50;

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; q?: string; page?: string }>;
}) {
  await requireUser("audit:read");
  const sp = await searchParams;
  const type = (ENTITY_TYPES as readonly string[]).includes(sp.type ?? "") ? sp.type : undefined;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const page = parsePage(sp.page);
  const where: Prisma.AuditLogWhereInput = {
    ...(type ? { entityType: type } : {}),
    ...(q ? { OR: [{ by: { contains: q } }, { action: { contains: q } }, { detail: { contains: q } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: { timestamp: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
  ]);

  return (
    <>
      <PageHeader title="ประวัติการใช้งานระบบ" icon="bi-journal-text" subtitle={`${total.toLocaleString("th-TH")} รายการ`} />
      <form method="get" className="filters card card-body mb-3">
        <div className="row g-2">
          <div className="col-md-6">
            <input name="q" className="form-control" placeholder="ค้นหาผู้ใช้ / การกระทำ / รายละเอียด" defaultValue={q ?? ""} />
          </div>
          <div className="col-md-4">
            <select name="type" aria-label="ประเภท" className="form-select" defaultValue={type ?? ""}>
              <option value="">ทุกประเภท</option>
              {ENTITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-2">
            <button className="btn btn-primary w-100">กรอง</button>
          </div>
        </div>
      </form>
      <div className="card">
        <div className="table-responsive">
          <table className="table table-sm table-hover">
            <thead className="table-light">
              <tr>
                <th>เวลา</th>
                <th>การกระทำ</th>
                <th>ประเภท</th>
                <th>ผู้ใช้</th>
                <th className="d-none d-lg-table-cell">รายละเอียด</th>
                <th className="d-none d-md-table-cell">IP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <td className="small text-nowrap">{thaiDateTime(l.timestamp)}</td>
                  <td className="small">
                    {l.action}
                    <DemoBadge show={l.isDemo} className="ms-1" />
                  </td>
                  <td>
                    <span className="badge text-bg-light border">{l.entityType}</span>
                  </td>
                  <td className="small">{l.by}</td>
                  <td className="d-none d-lg-table-cell small text-secondary text-break" style={{ maxWidth: 360 }}>
                    {l.detail}
                  </td>
                  <td className="d-none d-md-table-cell small font-monospace">{l.ip ?? "-"}</td>
                </tr>
              ))}
              {rows.length === 0 && <EmptyRow colSpan={6}>ไม่พบรายการ</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mt-3">
        <Pagination page={page} total={total} pageSize={PAGE} basePath="/admin/audit" params={{ type, q }} />
      </div>
    </>
  );
}
