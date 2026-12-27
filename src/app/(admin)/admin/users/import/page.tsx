import { getTerms } from "@/lib/settings";
import { roleLabel } from "@/lib/terms";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { ROLES } from "@/lib/labels";
import { canSendMail } from "@/lib/mail";
import { allowedDomain, googleConfigured } from "@/lib/google";
import { IMPORT_MAX_ROWS } from "@/lib/user-import";
import { PageHeader } from "@/components/admin/PageHeader";
import { ImportForm } from "./ImportForm";

export const metadata = { title: "นำเข้าผู้ใช้" };

export default async function ImportUsersPage() {
  const t = await getTerms();
  await requireUser("user:manage");
  const sections = await prisma.assetLocation.findMany({
    where: { isDemo: false },
    orderBy: { locationName: "asc" },
    select: { id: true, code: true, locationName: true },
  });
  const mailReady = canSendMail();
  const google = googleConfigured();
  return (
    <>
      <PageHeader
        title="นำเข้าผู้ใช้"
        icon="bi-file-earmark-arrow-up"
        subtitle={`เพิ่มผู้ใช้หลายคนพร้อมกันจากไฟล์ CSV (ครั้งละไม่เกิน ${IMPORT_MAX_ROWS} คน)`}
        actions={
          <Link href="/admin/users" className="btn btn-light">
            <i className="bi bi-arrow-left me-2" />
            กลับหน้าผู้ใช้งาน
          </Link>
        }
      />
      <div className="row g-4">
        <div className="col-xl-8">
          <ImportForm mailReady={mailReady} />
        </div>
        <div className="col-xl-4">
          <div className="card mb-4">
            <div className="card-header fw-medium">ขั้นตอน</div>
            <div className="card-body small">
              <ol className="ps-3 mb-3">
                <li>
                  ดาวน์โหลด{" "}
                  <a href="/api/users/import-template" download>
                    ไฟล์ Template (CSV)
                  </a>
                </li>
                <li>เปิดด้วย Excel / Google Sheets กรอกข้อมูลตั้งแต่แถวที่ 3 (แถวที่ 2 เป็นคำอธิบาย ลบได้)</li>
                <li>
                  บันทึกเป็น <strong>CSV UTF-8 (Comma delimited)</strong> เพื่อให้ภาษาไทยไม่เพี้ยน
                </li>
                <li>อัปโหลด → กด “ตรวจสอบไฟล์” → ถ้าไม่มีข้อผิดพลาด กด “นำเข้า”</li>
              </ol>
              <ul className="ps-3 mb-0 text-secondary">
                <li>ถ้ามีแถวผิดแม้แถวเดียว ระบบจะไม่นำเข้าเลย (ทั้งหมดหรือไม่มีเลย)</li>
                <li>ไม่มีคอลัมน์รหัสผ่าน เพื่อความปลอดภัย — ผู้ใช้ตั้งรหัสผ่านเองจากลิงก์ที่ระบบส่งทางอีเมลหรือที่ผู้ดูแลคัดลอกไปให้{google && ` หรือเข้าสู่ระบบด้วย Google (@${allowedDomain()})`}</li>
                <li>อีเมลเว้นว่างได้ ถ้าใส่ต้องไม่ซ้ำกับบัญชีอื่น</li>
              </ul>
            </div>
          </div>
          <div className="card mb-4">
            <div className="card-header fw-medium">ค่าในคอลัมน์ role</div>
            <ul className="list-group list-group-flush small">
              {ROLES.map((r) => (
                <li key={r} className="list-group-item d-flex justify-content-between">
                  <code>{r}</code>
                  <span>{roleLabel(r, t)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card">
            <div className="card-header fw-medium">ค่าในคอลัมน์ section (เฉพาะ SECTION)</div>
            <ul className="list-group list-group-flush small" style={{ maxHeight: 320, overflow: "auto" }}>
              {sections.length === 0 && <li className="list-group-item text-secondary">ยังไม่มี{t.section}</li>}
              {sections.map((s) => (
                <li key={s.id} className="list-group-item d-flex justify-content-between gap-2">
                  <span>{s.locationName}</span>
                  {s.code && <code>{s.code}</code>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
