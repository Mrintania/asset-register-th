import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { mailConfigured } from "@/lib/mail";
import type { Check } from "@/lib/setup";
import { systemStatus } from "@/lib/status";
import { thaiDateTime } from "@/lib/thai-date";
import { APP_VERSION } from "@/lib/version";
import { TestMailForm } from "./TestMailForm";

export const metadata = { title: "สถานะระบบ" };

const ICON: Record<Check["state"], { cls: string; text: string }> = {
  ok: { cls: "bi-check-circle-fill text-success", text: "ปกติ" },
  warn: { cls: "bi-exclamation-triangle-fill text-warning", text: "ควรตรวจ" },
  fail: { cls: "bi-x-circle-fill text-danger", text: "มีปัญหา" },
};

export default async function StatusPage() {
  const me = await requireUser("settings:write");
  const [checks, account] = await Promise.all([
    systemStatus(prisma),
    prisma.user.findUnique({ where: { id: me.id }, select: { email: true } }),
  ]);
  const bad = checks.filter((c) => c.state !== "ok").length;
  return (
    <>
      <PageHeader
        title="สถานะระบบ"
        icon="bi-heart-pulse"
        subtitle={`${bad ? `มี ${bad} เรื่องที่ควรดู` : "ทุกอย่างปกติ"} · ตรวจเมื่อ ${thaiDateTime(new Date())}`}
        actions={
          <Link href="/admin/backup" className="btn btn-outline-primary">
            <i className="bi bi-database-down me-2" />
            สำรองข้อมูล
          </Link>
        }
      />
      <div className="row g-4">
        <div className="col-lg-7">
          <div className="card">
            <ul className="list-group list-group-flush">
              <li className="list-group-item d-flex gap-3">
                <i className="bi bi-info-circle text-secondary" aria-hidden />
                <div>รุ่นของระบบ {APP_VERSION}</div>
              </li>
              {checks.map((c) => (
                <li key={c.label} className="list-group-item d-flex gap-3">
                  <i className={`bi ${ICON[c.state].cls}`} aria-hidden />
                  <div className="text-break">
                    <span className="visually-hidden">{ICON[c.state].text}: </span>
                    {c.label}
                    {c.hint && <div className="small text-secondary">{c.hint}</div>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="col-lg-5">
          <div className="card">
            <div className="card-header fw-medium">ทดสอบการส่งอีเมล</div>
            <div className="card-body">
              {mailConfigured() ? (
                <TestMailForm email={account?.email ?? ""} />
              ) : (
                <div className="small">
                  ยังไม่ได้ตั้งค่าอีเมล ระบบใช้งานได้ครบโดยไม่ต้องมี ยกเว้นลืมรหัสผ่านด้วยตนเองและรหัส OTP ทางอีเมล
                  <div className="text-secondary mt-2">
                    ถ้าต้องการใช้ ให้ผู้ดูแลเครื่องใส่ค่า SMTP_… ในไฟล์ .env แล้วสั่ง <code>./manage.sh restart</code>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
