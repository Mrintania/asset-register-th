import { getTerms } from "@/lib/settings";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { can } from "@/lib/rbac";
import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { EmptyRow } from "@/components/ui/EmptyRow";
import { DemoBadge } from "@/components/ui/StatusBadge";
import { personName } from "@/lib/labels";
import { SectionForm, type SectionUserOption } from "./SectionForm";
import { deleteSection } from "./actions";

export const generateMetadata = async () => ({ title: (await getTerms()).section });

const MEMBER = { id: true, username: true, displayName: true, rank: true, isActive: true } as const;

export default async function SectionsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const t = await getTerms();
  const user = await requireUser("master:read");
  const canWrite = can(user.role, "master:write");
  const canAssign = can(user.role, "user:manage");
  const { edit } = await searchParams;

  const [rows, sectionUsers] = await Promise.all([
    prisma.assetLocation.findMany({
      orderBy: [{ building: "asc" }, { locationName: "asc" }],
      include: {
        members: { select: MEMBER, orderBy: { displayName: "asc" } },
        _count: { select: { assets: { where: { deletedAt: null } } } },
      },
    }),
    canAssign
      ? prisma.user.findMany({
          where: { role: "SECTION" },
          orderBy: [{ isActive: "desc" }, { displayName: "asc" }],
          select: { ...MEMBER, sectionId: true, section: { select: { locationName: true } } },
        })
      : null,
  ]);
  const editing = canWrite && edit ? rows.find((r) => r.id === edit) ?? null : null;
  const options: SectionUserOption[] | null =
    sectionUsers?.map(({ section, ...u }) => ({ ...u, sectionName: section?.locationName ?? null })) ?? null;

  return (
    <>
      <PageHeader title={t.section} icon="bi-diagram-3" subtitle={`ทั้งหมด ${rows.length} ${t.section}`} />
      <div className="row g-4">
        <div className={canWrite ? "col-lg-8" : "col-12"}>
          <div className="card">
            <div className="table-responsive">
              <table className="table table-hover">
                <thead className="table-light">
                  <tr>
                    <th>{t.section}</th>
                    <th className="d-none d-md-table-cell">อาคาร / ห้อง</th>
                    <th className="d-none d-md-table-cell">ผู้ดูแล{t.section}</th>
                    <th className="text-end">ครุภัณฑ์</th>
                    {canWrite && <th style={{ width: 110 }} />}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.locationName}
                        <DemoBadge show={r.isDemo} />
                        <div className="small text-secondary d-md-none">
                          {[r.building, r.room].filter(Boolean).join(" / ")}
                        </div>
                      </td>
                      <td className="d-none d-md-table-cell">{[r.building, r.room].filter(Boolean).join(" / ") || "-"}</td>
                      <td className="d-none d-md-table-cell small">
                        {r.members.length === 0
                          ? "-"
                          : r.members.map((m) => (
                              <div key={m.id} className={m.isActive ? undefined : "text-secondary"}>
                                {personName(m)}
                                {!m.isActive && <span className="badge text-bg-secondary ms-1">ระงับ</span>}
                              </div>
                            ))}
                      </td>
                      <td className="text-end">
                        <Link href={`/admin/assets?location=${r.id}`}>{r._count.assets}</Link>
                      </td>
                      {canWrite && (
                        <td className="text-end text-nowrap">
                          <Link
                            href={`/admin/sections?edit=${r.id}`}
                            className="btn btn-sm btn-outline-primary me-1"
                            title="แก้ไข"
                            aria-label="แก้ไข"
                          >
                            <i className="bi bi-pencil" />
                          </Link>
                          <ConfirmAction
                            action={deleteSection.bind(null, r.id)}
                            icon="bi-trash"
                            ariaLabel="ลบ"
                            title={`ลบ${t.section}`}
                            body={<>ต้องการลบ “{r.locationName}” ใช่หรือไม่?</>}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                  {rows.length === 0 && <EmptyRow colSpan={5}>ยังไม่มี{t.section} — เพิ่ม{t.section}ก่อนบันทึกครุภัณฑ์</EmptyRow>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        {canWrite && (
          <div className="col-lg-4">
            <div className="card">
              <div className="card-header fw-medium">{editing ? `แก้ไข${t.section}` : `เพิ่ม${t.section}`}</div>
              <div className="card-body">
                <SectionForm value={editing} sectionUsers={options} />
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
