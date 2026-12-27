import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { personName } from "@/lib/labels";
import { getTerms } from "@/lib/settings";
import { roleLabel } from "@/lib/terms";
import { hasUsablePassword } from "@/lib/password";
import { canSendMail } from "@/lib/mail";
import { allowedDomain, googleConfigured } from "@/lib/google";
import { thaiDateTime } from "@/lib/thai-date";
import { stepUpFor } from "@/lib/step-up";
import { PageHeader } from "@/components/admin/PageHeader";
import { ChangePasswordForm, EmailOtpCard, TotpCard } from "./AccountForms";

export const metadata = { title: "บัญชีของฉัน" };

export default async function AccountPage() {
  const me = await requireUser("asset:read");
  const u = await prisma.user.findUniqueOrThrow({
    where: { id: me.id },
    select: {
      username: true,
      displayName: true,
      rank: true,
      position: true,
      email: true,
      role: true,
      passwordHash: true,
      lastLoginAt: true,
      totpEnabledAt: true,
      emailOtpEnabledAt: true,
    },
  });
  const domain = allowedDomain();
  const google = googleConfigured() && !!u.email?.endsWith(`@${domain}`);
  const mfaOn = !!u.totpEnabledAt || (!!u.emailOtpEnabledAt && !!u.email);
  const stepUp = stepUpFor(u);

  return (
    <>
      <PageHeader title="บัญชีของฉัน" icon="bi-person-gear" subtitle="ข้อมูลส่วนตัวและความปลอดภัยในการเข้าสู่ระบบ" />
      <div className="row g-4">
        <div className="col-lg-5">
          <div className="card mb-4">
            <div className="card-header fw-medium">ข้อมูลบัญชี</div>
            <div className="card-body">
              <dl className="row small mb-0">
                <dt className="col-4 text-secondary fw-normal">ชื่อ</dt>
                <dd className="col-8">{personName(u)}</dd>
                <dt className="col-4 text-secondary fw-normal">ชื่อผู้ใช้</dt>
                <dd className="col-8">{u.username}</dd>
                <dt className="col-4 text-secondary fw-normal">อีเมล</dt>
                <dd className="col-8">{u.email ?? <span className="text-secondary">— ยังไม่ได้ลงทะเบียน —</span>}</dd>
                <dt className="col-4 text-secondary fw-normal">ตำแหน่ง</dt>
                <dd className="col-8">{u.position ?? "—"}</dd>
                <dt className="col-4 text-secondary fw-normal">บทบาท</dt>
                <dd className="col-8">{roleLabel(u.role, await getTerms())}</dd>
                <dt className="col-4 text-secondary fw-normal">เข้าระบบล่าสุด</dt>
                <dd className="col-8">{thaiDateTime(u.lastLoginAt)}</dd>
                <dt className="col-4 text-secondary fw-normal">Google</dt>
                <dd className="col-8 mb-0">
                  {google ? (
                    <span className="text-success">
                      <i className="bi bi-check-circle me-1" />
                      เข้าสู่ระบบด้วย Google ได้
                    </span>
                  ) : (
                    <span className="text-secondary">{googleConfigured() ? `ใช้ได้เมื่ออีเมลเป็น @${domain}` : "ระบบไม่ได้เปิดใช้"}</span>
                  )}
                </dd>
              </dl>
              <div className="form-text mt-3">แก้ไขชื่อ ตำแหน่ง หรืออีเมลได้โดยผู้ดูแลระบบ</div>
            </div>
          </div>
          <div className="card">
            <div className="card-header fw-medium">{hasUsablePassword(u.passwordHash) ? "เปลี่ยนรหัสผ่าน" : "ตั้งรหัสผ่าน"}</div>
            <div className="card-body">
              <ChangePasswordForm hasPassword={hasUsablePassword(u.passwordHash)} stepUp={stepUp} />
            </div>
          </div>
        </div>
        <div className="col-lg-7">
          <div className={`alert ${mfaOn ? "alert-success" : "alert-warning"} small`}>
            <i className={`bi ${mfaOn ? "bi-shield-check" : "bi-shield-exclamation"} me-2`} />
            {mfaOn
              ? "เปิดใช้การยืนยันตัวตนหลายขั้นตอน (MFA) แล้ว — ทุกครั้งที่เข้าสู่ระบบ (รวมถึงผ่าน Google) ต้องกรอกรหัสขั้นที่ 2"
              : "แนะนำให้เปิดใช้ MFA อย่างน้อย 1 วิธี เพื่อป้องกันบัญชีกรณีรหัสผ่านรั่วไหล"}
          </div>
          <TotpCard enabledAt={u.totpEnabledAt?.toISOString() ?? null} stepUp={stepUp} />
          <EmailOtpCard
            enabledAt={u.emailOtpEnabledAt?.toISOString() ?? null}
            email={u.email}
            mailReady={canSendMail()}
            stepUp={stepUp}
          />
        </div>
      </div>
    </>
  );
}
