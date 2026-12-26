import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { can } from "@/lib/rbac";
import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { EmptyRow } from "@/components/ui/EmptyRow";
import { DemoBadge } from "@/components/ui/StatusBadge";
import { CategoryForm } from "./CategoryForm";
import { deleteCategory } from "./actions";

export const metadata = { title: "หมวดหมู่ครุภัณฑ์" };

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const user = await requireUser("master:read");
  const canWrite = can(user.role, "master:write");
  const { edit } = await searchParams;

  const rows = await prisma.assetCategory.findMany({
    orderBy: { categoryName: "asc" },
    include: { _count: { select: { assets: { where: { deletedAt: null } } } } },
  });
  const editing = canWrite && edit ? rows.find((r) => r.id === edit) ?? null : null;

  return (
    <>
      <PageHeader title="หมวดหมู่ครุภัณฑ์" icon="bi-tags" subtitle={`ทั้งหมด ${rows.length} หมวด`} />
      <div className="row g-4">
        <div className={canWrite ? "col-lg-8" : "col-12"}>
          <div className="card">
            <div className="table-responsive">
              <table className="table table-hover">
                <thead className="table-light">
                  <tr>
                    <th>หมวดหมู่</th>
                    <th className="d-none d-md-table-cell">รหัส</th>
                    <th className="text-end">จำนวนครุภัณฑ์</th>
                    {canWrite && <th className="text-end" style={{ width: 110 }} />}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span
                          className="asset-avatar me-2 align-middle"
                          style={{ width: 36, height: 36, fontSize: "1.1rem", background: `${r.color}1a` }}
                        >
                          {r.icon}
                        </span>
                        {r.categoryName}
                        <DemoBadge show={r.isDemo} />
                        {!r.isPublic && (
                          <span className="badge text-bg-dark ms-2" title="ไม่แสดงในหน้า Public Portal">
                            <i className="bi bi-lock-fill me-1" />
                            ไม่แสดงสาธารณะ
                          </span>
                        )}
                        {r.note && <div className="small text-secondary ms-5">{r.note}</div>}
                      </td>
                      <td className="d-none d-md-table-cell">{r.code ?? "-"}</td>
                      <td className="text-end">
                        <Link href={`/admin/assets?category=${r.id}`}>{r._count.assets}</Link>
                      </td>
                      {canWrite && (
                        <td className="text-end text-nowrap">
                          <Link
                            href={`/admin/categories?edit=${r.id}`}
                            className="btn btn-sm btn-outline-primary me-1"
                            title="แก้ไข"
                            aria-label="แก้ไข"
                          >
                            <i className="bi bi-pencil" />
                          </Link>
                          <ConfirmAction
                            action={deleteCategory.bind(null, r.id)}
                            icon="bi-trash"
                            ariaLabel="ลบ"
                            title="ลบหมวดหมู่"
                            body={<>ต้องการลบหมวด “{r.categoryName}” ใช่หรือไม่?</>}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                  {rows.length === 0 && <EmptyRow colSpan={4}>ยังไม่มีหมวดหมู่</EmptyRow>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        {canWrite && (
          <div className="col-lg-4">
            <div className="card">
              <div className="card-header fw-medium">{editing ? "แก้ไขหมวดหมู่" : "เพิ่มหมวดหมู่"}</div>
              <div className="card-body">
                <CategoryForm value={editing} />
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
