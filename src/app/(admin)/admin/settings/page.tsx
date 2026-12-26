import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { logoUrl } from "@/lib/storage-url";
import { getSettings, getTerms } from "@/lib/settings";
import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { currentFiscalYearBE } from "@/lib/thai-date";
import { LogoForm } from "./LogoForm";
import { NumberForm } from "./NumberForm";
import { SettingsForm } from "./SettingsForm";
import { clearDemoAction, createDemoAction } from "./actions";

export const metadata = { title: "ตั้งค่าระบบ" };

export default async function SettingsPage() {
  const t = await getTerms();
  await requireUser("settings:write");
  const [s, demoCount] = await Promise.all([getSettings(), prisma.asset.count({ where: { isDemo: true } })]);
  return (
    <>
      <PageHeader title="ตั้งค่าระบบ" icon="bi-gear" />
      <div className="row g-4">
        <div className="col-xl-8">
          <SettingsForm s={s} />
        </div>
        <div className="col-xl-4">
          <NumberForm mode={s.assetNumberMode} pattern={s.assetNumberPattern} fiscalYear={currentFiscalYearBE()} />
          <LogoForm logo={logoUrl(s.logoFile)} custom={!!s.logoFile} />
          <div className="card border-warning">
            <div className="card-header fw-medium bg-warning-subtle">
              <i className="bi bi-database-gear me-2" />
              ข้อมูลสาธิต (Demo)
            </div>
            <div className="card-body">
              <p className="small">
                สร้างหมวดหมู่ {t.section}ตัวอย่าง 8 {t.section} ครุภัณฑ์ตัวอย่าง 15 รายการ พร้อมประวัติย้าย/ยืม-คืน/ซ่อม
                และบัญชีเจ้าหน้าที่{t.section} 3 บัญชี สำหรับทดลองใช้งานและฝึกอบรม ทุกรายการมีรหัสขึ้นต้น <code>DEMO-</code>
              </p>
              <p className="small">
                บัญชีตัวอย่าง (<code>demo.s02</code>, <code>demo.s04</code>, <code>demo.s07</code>) ถูกสร้างแบบ
                <strong>ปิดใช้งานและไม่มีรหัสผ่าน</strong> — ถ้าจะใช้ทดลอง ให้ตั้งรหัสผ่านและเปิดใช้งานที่หน้า “ผู้ใช้งาน”
              </p>
              <p className="small mb-3">
                ปัจจุบันมีครุภัณฑ์ Demo: <strong>{demoCount}</strong> รายการ
              </p>
              <div className="d-flex flex-wrap gap-2">
                <ConfirmAction
                  action={createDemoAction}
                  label="สร้างข้อมูล Demo"
                  icon="bi-plus-circle"
                  variant="outline-primary"
                  confirmVariant="primary"
                  title="สร้างข้อมูลสาธิต"
                  body="ระบบจะเพิ่มข้อมูลตัวอย่างที่ติดป้าย DEMO ลงฐานข้อมูล ต้องการดำเนินการต่อหรือไม่?"
                />
                <ConfirmAction
                  action={clearDemoAction}
                  label="ล้างข้อมูล Demo"
                  icon="bi-trash"
                  title="ล้างข้อมูลสาธิต"
                  typePhrase="ล้าง DEMO"
                  body={
                    <>
                      ลบ<strong>เฉพาะ</strong>ข้อมูลที่เป็น Demo (isDemo = true) และไฟล์รูปของรายการเหล่านั้น
                      <br />
                      ข้อมูลจริงจะไม่ถูกลบ
                    </>
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
