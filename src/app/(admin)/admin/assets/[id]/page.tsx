/* eslint-disable @next/next/no-img-element -- QR is an SVG route */
import { flag, getSettings } from "@/lib/settings";
import { showsRequisitionNo, termsOf } from "@/lib/terms";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { can } from "@/lib/rbac";
import { assetScope } from "@/lib/scope";
import { CONDITION_LABEL, MAINTENANCE_TYPE_LABEL, MOVEMENT_LABEL } from "@/lib/labels";
import { money, thaiDate, thaiDateTime } from "@/lib/thai-date";
import { PageHeader } from "@/components/admin/PageHeader";
import { AssetPhoto } from "@/components/assets/AssetPhoto";
import { DemoBadge, MaintenanceStatusBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyRow } from "@/components/ui/EmptyRow";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { deleteAsset } from "../actions";

// Long-lived assets accumulate history; the page shows the latest N of each.
const HISTORY = 100;

export default async function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSettings();
  const t = termsOf(s);
  const portal = flag(s.publicPortal);
  const user = await requireUser("asset:read");
  const { id } = await params;
  const [a, audit] = await Promise.all([
    prisma.asset.findFirst({
      where: { id, deletedAt: null, ...assetScope(user) },
      include: {
        category: true,
        location: true,
        movements: {
          orderBy: { dateTime: "desc" },
          take: HISTORY,
          include: { fromLocation: { select: { locationName: true } }, toLocation: { select: { locationName: true } } },
        },
        maintenance: { orderBy: { createdAt: "desc" }, take: HISTORY },
        _count: { select: { movements: true, maintenance: true } },
      },
    }),
    can(user.role, "audit:read")
      ? prisma.auditLog.findMany({
          where: { entityType: "ASSET", entityId: id },
          orderBy: { timestamp: "desc" },
          take: 30,
          select: { id: true, action: true, by: true, timestamp: true },
        })
      : [],
  ]);
  if (!a) notFound();
  const canWrite = can(user.role, "asset:write");
  const code = encodeURIComponent(a.assetCode);

  const info: [string, React.ReactNode][] = [
    [t.assetCode, <code key="c">{a.assetCode}</code>],
    ["หมวดหมู่", `${a.category.icon} ${a.category.categoryName}`],
    ["ยี่ห้อ / รุ่น", [a.brand, a.model].filter(Boolean).join(" / ") || "-"],
    ["หมายเลขเครื่อง (S/N)", a.serialNumber || "-"],
    ["หน่วยที่เบิก", a.requisitionUnit || "-"],
    [`${t.section}ที่เบิก`, [a.location.locationName, a.location.building, a.location.room].filter(Boolean).join(" · ")],
    ...(showsRequisitionNo(t) ? ([["เลขที่ใบเบิก", a.requisitionNo || "-"]] as [string, React.ReactNode][]) : []),
    ["ผู้รับผิดชอบ", a.responsiblePerson || "-"],
    ["สภาพ", CONDITION_LABEL[a.condition]],
    ["วันที่ได้มา", thaiDate(a.acquisitionDate)],
    ["ปีงบประมาณ", a.fiscalYear ? `พ.ศ. ${a.fiscalYear}` : "-"],
    ["ราคาต่อหน่วย", `${money(a.price)} บาท`],
    ["แหล่งเงิน", a.fundingSource || "-"],
    ["แก้ไขล่าสุด", thaiDateTime(a.updatedAt)],
  ];

  return (
    <>
      <PageHeader
        title={a.assetName}
        subtitle={
          <>
            <StatusBadge status={a.status} /> <DemoBadge show={a.isDemo} className="" />{" "}
            {!a.category.isPublic && (
              <span className="badge text-bg-dark">
                <i className="bi bi-lock-fill me-1" />
                ไม่แสดงใน Public Portal
              </span>
            )}
          </>
        }
        actions={
          <>
            <Link href="/admin/assets" className="btn btn-light">
              <i className="bi bi-arrow-left me-1" />
              รายการ
            </Link>
            {canWrite && (
              <>
                <Link href={`/admin/movements/new?code=${code}`} className="btn btn-outline-primary">
                  <i className="bi bi-arrow-left-right me-1" />
                  ย้าย / ยืม / คืน
                </Link>
                <Link href={`/admin/maintenance/new?code=${code}`} className="btn btn-outline-warning">
                  <i className="bi bi-tools me-1" />
                  แจ้งซ่อม
                </Link>
                <Link href={`/admin/assets/${a.id}/edit`} className="btn btn-primary">
                  <i className="bi bi-pencil me-1" />
                  แก้ไข
                </Link>
              </>
            )}
            {can(user.role, "asset:delete") && (
              <ConfirmAction
                action={deleteAsset.bind(null, a.id)}
                icon="bi-trash"
                label="ลบ"
                size="lg"
                title="ลบครุภัณฑ์ออกจากทะเบียน"
                redirectTo="/admin/assets"
                typePhrase={a.assetCode}
                body={
                  <>
                    <p>
                      ใช้กรณี<strong>บันทึกผิด</strong>เท่านั้น ถ้าครุภัณฑ์ถูกจำหน่ายหรือสูญหาย ให้บันทึกผ่าน “ย้าย / ยืม / คืน”
                      แทน เพื่อให้มีประวัติในทะเบียน
                    </p>
                    <p className="mb-0 small text-secondary">ข้อมูลจะถูกซ่อน (soft delete) และบันทึกใน Audit Log</p>
                  </>
                }
              />
            )}
          </>
        }
      />

      <div className="row g-4">
        <div className="col-lg-4">
          <AssetPhoto imageFileName={a.imageFileName} icon={a.category.icon} color={a.category.color} alt={a.assetName} />
          <div className="card mt-3">
            <div className="card-body d-flex gap-3 align-items-center">
              <img src={`/api/qr/${a.verificationCode}`} alt="QR ตรวจสอบ" width={96} height={96} />
              <div className="small">
                <div className="text-secondary">รหัสตรวจสอบ</div>
                <div className="fs-5 fw-medium font-monospace">{a.verificationCode}</div>
                <Link href={`/verify/${a.verificationCode}`} target="_blank" className="small">
                  {portal && a.category.isPublic ? "เปิดหน้าตรวจสอบสาธารณะ" : "เปิดหน้าตรวจสอบ (เฉพาะผู้เข้าสู่ระบบ)"}{" "}
                  <i className="bi bi-box-arrow-up-right" />
                </Link>
              </div>
            </div>
          </div>
        </div>
        <div className="col-lg-8">
          <div className="card mb-4">
            <div className="card-body">
              <dl className="row mb-0">
                {info.map(([k, v]) => (
                  <div className="col-md-6 d-flex py-1 border-bottom" key={k}>
                    <dt className="fw-normal text-secondary me-2" style={{ minWidth: 140 }}>
                      {k}
                    </dt>
                    <dd className="mb-0">{v}</dd>
                  </div>
                ))}
              </dl>
              {a.note && <div className="mt-3 small" style={{ whiteSpace: "pre-wrap" }}>{a.note}</div>}
            </div>
          </div>

          <div className="card mb-4">
            <div className="card-header fw-medium">
              <i className="bi bi-arrow-left-right me-2" />
              ประวัติการย้าย / ยืม / คืน ({a._count.movements})
            </div>
            <div className="table-responsive">
              <table className="table table-sm mb-0">
                <thead className="table-light">
                  <tr>
                    <th>วันที่</th>
                    <th>รายการ</th>
                    <th>รายละเอียด</th>
                    <th>ผู้บันทึก</th>
                  </tr>
                </thead>
                <tbody>
                  {a.movements.map((m) => (
                    <tr key={m.id}>
                      <td className="text-nowrap small">{thaiDateTime(m.dateTime)}</td>
                      <td>
                        <span className="badge text-bg-light border">{MOVEMENT_LABEL[m.action]}</span>
                      </td>
                      <td className="small">
                        {m.fromLocation?.locationName && <>{m.fromLocation.locationName} → </>}
                        {m.toLocation?.locationName}
                        {m.borrowerName && <> ผู้ยืม: {m.borrowerName}</>}
                        {m.dueDate && <> · กำหนดคืน {thaiDate(m.dueDate)}</>}
                        {m.action === "BORROW" && m.returnedAt && <> · คืนแล้ว {thaiDate(m.returnedAt)}</>}
                        {m.note && <div className="text-secondary">{m.note}</div>}
                      </td>
                      <td className="small">{m.by}</td>
                    </tr>
                  ))}
                  {a.movements.length === 0 && (
                    <EmptyRow colSpan={4} className="small py-3">
                      ยังไม่มีประวัติ
                    </EmptyRow>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card mb-4">
            <div className="card-header fw-medium">
              <i className="bi bi-tools me-2" />
              ประวัติการซ่อมบำรุง ({a._count.maintenance})
            </div>
            <div className="table-responsive">
              <table className="table table-sm mb-0">
                <thead className="table-light">
                  <tr>
                    <th>วันที่</th>
                    <th>ประเภท / อาการ</th>
                    <th className="text-end">ค่าใช้จ่าย</th>
                    <th>สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {a.maintenance.map((m) => (
                    <tr key={m.id}>
                      <td className="text-nowrap small">
                        {thaiDate(m.startDate ?? m.createdAt)}
                        {m.endDate && <> – {thaiDate(m.endDate)}</>}
                      </td>
                      <td className="small">
                        <div className="text-secondary">{MAINTENANCE_TYPE_LABEL[m.type]}</div>
                        {m.detail}
                        {m.vendor && <div className="text-secondary">ผู้ให้บริการ: {m.vendor}</div>}
                      </td>
                      <td className="text-end small">{money(m.cost)}</td>
                      <td>
                        {canWrite ? (
                          <Link href={`/admin/maintenance/${m.id}`} className="text-decoration-none">
                            <MaintenanceStatusBadge status={m.status} />
                          </Link>
                        ) : (
                          <MaintenanceStatusBadge status={m.status} />
                        )}
                      </td>
                    </tr>
                  ))}
                  {a.maintenance.length === 0 && (
                    <EmptyRow colSpan={4} className="small py-3">
                      ยังไม่มีประวัติ
                    </EmptyRow>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {audit.length > 0 && (
            <div className="card">
              <div className="card-header fw-medium">
                <i className="bi bi-journal-text me-2" />
                Audit Log
              </div>
              <ul className="list-group list-group-flush small">
                {audit.map((l) => (
                  <li key={l.id} className="list-group-item d-flex justify-content-between gap-3">
                    <span>
                      {l.action} — {l.by}
                    </span>
                    <span className="text-secondary text-nowrap">{thaiDateTime(l.timestamp)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
