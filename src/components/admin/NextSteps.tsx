import Link from "next/link";
import { hideNextSteps } from "@/app/(admin)/admin/settings/actions";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { prisma } from "@/lib/db";
import { mailConfigured } from "@/lib/mail";
import type { Settings } from "@/lib/settings";
import { termsOf } from "@/lib/terms";

/** Shown to admins after first setup until they hide it. */
export async function NextSteps({ s }: { s: Settings }) {
  const t = termsOf(s);
  const [sections, assets, users] = await Promise.all([
    prisma.assetLocation.count({ where: { isDemo: false } }),
    prisma.asset.count({ where: { isDemo: false, deletedAt: null } }),
    prisma.user.count({ where: { isDemo: false } }),
  ]);
  // done: null = can't be checked from here, the admin decides.
  const items: { done: boolean | null; label: string; hint: string; href: string }[] = [
    { done: sections > 0, label: `เพิ่ม${t.section}`, hint: `ต้องมีก่อนเพิ่มครุภัณฑ์ และใส่รหัสด้วยถ้าใช้ประกอบ${t.assetCode}`, href: "/admin/sections" },
    { done: assets > 0, label: "เพิ่มครุภัณฑ์", hint: "เพิ่มทีละรายการ หรือนำเข้าจากทะเบียนเดิม (CSV)", href: "/admin/assets/import" },
    { done: users > 1, label: "เพิ่มผู้ใช้", hint: "เพิ่มทีละคนหรือนำเข้าจากไฟล์", href: "/admin/users" },
    { done: mailConfigured(), label: "ตั้งค่าอีเมล", hint: "ไม่บังคับ — ถ้าไม่มี ให้คัดลอกลิงก์ตั้งรหัสผ่านไปส่งเอง ตั้งโดยผู้ดูแลเครื่องในไฟล์ .env (SMTP_…) แล้วทดสอบที่หน้าสถานะระบบ", href: "/admin/status" },
    { done: !!(s.preparedBy && s.approvedBy), label: "ตั้งผู้ลงนามในรายงาน", hint: "ชื่อและตำแหน่งท้ายรายงาน", href: "/admin/settings" },
    { done: null, label: "คัดลอกไฟล์สำรองออกนอกเครื่อง", hint: "ระบบสำรองให้ทุกวัน แต่เก็บในเครื่องเดียวกัน ถ้าดิสก์เสียจะหายไปด้วย", href: "/admin/backup" },
    { done: null, label: "ตรวจข้อความนโยบาย (PDPA)", hint: "ให้ผู้รับผิดชอบข้อมูลส่วนบุคคลของหน่วยอ่านก่อนเปิดใช้จริง", href: "/privacy" },
  ];
  return (
    <section className="card mb-4" aria-labelledby="next-steps">
      <div className="card-header d-flex justify-content-between align-items-center gap-2">
        <h2 id="next-steps" className="h6 mb-0">
          สิ่งที่ควรทำต่อ
        </h2>
        <ConfirmAction action={hideNextSteps} label="ซ่อน" icon="bi-x-lg" variant="outline-secondary" title="ซ่อนรายการนี้" body="รายการนี้จะไม่แสดงอีก ทุกข้อยังทำได้จากเมนูตามปกติ" />
      </div>
      <ul className="list-group list-group-flush">
        {items.map((i) => (
          <li className="list-group-item d-flex gap-2" key={i.label}>
            <i className={`bi ${i.done ? "bi-check-circle-fill text-success" : "bi-circle text-secondary"}`} aria-hidden />
            <div>
              <Link href={i.href}>{i.label}</Link>
              {i.done && <span className="visually-hidden"> (ทำแล้ว)</span>}
              <div className="small text-secondary">{i.hint}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
