import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { ASSET_IMPORT_MAX_ROWS, importTargets } from "@/lib/asset-import";
import { requireUser } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";
import { termsOf } from "@/lib/terms";
import { AssetImportForm } from "./AssetImportForm";

export const metadata = { title: "นำเข้าครุภัณฑ์" };

export default async function ImportAssetsPage() {
  const user = await requireUser("asset:write");
  const s = await getSettings();
  const t = termsOf(s);
  const { categories, sections } = await importTargets(prisma, user);
  const lists = [
    { title: "หมวดหมู่", href: "/admin/categories", items: categories },
    { title: t.section, href: "/admin/sections", items: sections },
  ];
  return (
    <>
      <PageHeader
        title="นำเข้าครุภัณฑ์"
        icon="bi-file-earmark-arrow-up"
        subtitle={`เพิ่มครุภัณฑ์จากทะเบียนเดิมด้วยไฟล์ CSV (ครั้งละไม่เกิน ${ASSET_IMPORT_MAX_ROWS.toLocaleString("th-TH")} รายการ)`}
        actions={
          <Link href="/admin/assets" className="btn btn-light">
            <i className="bi bi-arrow-left me-2" />
            กลับหน้าทะเบียน
          </Link>
        }
      />
      <div className="row g-4">
        <div className="col-xl-8">
          <AssetImportForm />
        </div>
        <div className="col-xl-4">
          <div className="card mb-4">
            <div className="card-header fw-medium">ขั้นตอน</div>
            <div className="card-body small">
              <ol className="ps-3 mb-3">
                <li>
                  ดาวน์โหลด{" "}
                  <a href="/api/assets/import-template" download>
                    ไฟล์ตัวอย่าง (CSV)
                  </a>
                </li>
                <li>เปิดด้วย Excel แล้ววางข้อมูลจากทะเบียนเดิมให้ตรงหัวคอลัมน์ (แถวที่ 2 เป็นคำอธิบาย ลบได้)</li>
                <li>
                  บันทึกเป็น <strong>CSV UTF-8 (Comma delimited)</strong>
                </li>
                <li>เลือกไฟล์ → “ตรวจสอบไฟล์” → ดูตัวอย่างว่าวันที่และราคาถูกต้อง → “นำเข้า”</li>
              </ol>
              <ul className="ps-3 mb-0 text-secondary">
                <li>ผิดแม้แถวเดียว ระบบจะไม่นำเข้าเลย แก้ในไฟล์แล้วตรวจใหม่ได้ทันที</li>
                <li>วันที่อ่านเป็น วัน/เดือน/ปี ใช้ได้ทั้ง พ.ศ. และ ค.ศ.</li>
                {s.assetNumberMode === "auto" && <li>เว้น{t.assetCode}ว่างไว้ ระบบจะออกเลขให้ตามรูปแบบที่ตั้งไว้</li>}
                <li>รูปภาพเพิ่มภายหลังในหน้าของแต่ละรายการ</li>
                {can(user.role, "backup:manage") && (
                  <li>
                    ควร<Link href="/admin/backup">สำรองข้อมูล</Link>ก่อนนำเข้าไฟล์ใหญ่ เพื่อย้อนกลับได้ทั้งชุด
                  </li>
                )}
              </ul>
            </div>
          </div>
          {lists.map((l) => (
            <div className="card mb-4" key={l.title}>
              <div className="card-header fw-medium d-flex justify-content-between">
                {l.title}ที่ใช้ได้
                {can(user.role, "master:write") && (
                  <Link href={l.href} className="small fw-normal">
                    เพิ่ม/แก้ไข
                  </Link>
                )}
              </div>
              <ul className="list-group list-group-flush small" style={{ maxHeight: 260, overflow: "auto" }} tabIndex={0} aria-label={`${l.title}ที่ใช้ได้`}>
                {l.items.length === 0 && <li className="list-group-item text-secondary">ยังไม่มี{l.title} — ต้องเพิ่มก่อนนำเข้า</li>}
                {l.items.map((x) => (
                  <li key={x.id} className="list-group-item d-flex justify-content-between gap-2">
                    <span>{x.name}</span>
                    {x.code && <code>{x.code}</code>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
