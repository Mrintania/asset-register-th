import { getTerms } from "@/lib/settings";
import { roleLabel } from "@/lib/terms";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { personName } from "@/lib/labels";
import { ARGON2_PREFIX } from "@/lib/password";
import { thaiDateTime } from "@/lib/thai-date";
import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { DemoBadge } from "@/components/ui/StatusBadge";
import { canSendMail } from "@/lib/mail";
import { PasswordLinkButton } from "./PasswordLink";
import { EditUserForm, NewUserForm } from "./UserForms";
import { deleteUser, resetMfa, revokeSessions, sendPasswordLink, unlockUser } from "./actions";

export const metadata = { title: "ผู้ใช้งาน" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const t = await getTerms();
  const me = await requireUser("user:manage");
  const { edit } = await searchParams;
  const now = new Date();
  const [rows, noPassword, sections] = await Promise.all([
    prisma.user.findMany({
      orderBy: [{ isActive: "desc" }, { role: "asc" }, { username: "asc" }],
      select: {
        id: true,
        username: true,
        displayName: true,
        rank: true,
        position: true,
        email: true,
        totpEnabledAt: true,
        emailOtpEnabledAt: true,
        role: true,
        sectionId: true,
        isActive: true,
        isDemo: true,
        lastLoginAt: true,
        lockedUntil: true,
        section: { select: { locationName: true } },
        _count: { select: { sessions: { where: { expiresAt: { gt: now } } } } },
      },
    }),
    // Ids only — password hashes never leave the database for this page.
    prisma.user.findMany({ where: { NOT: { passwordHash: { startsWith: ARGON2_PREFIX } } }, select: { id: true } }),
    prisma.assetLocation.findMany({ orderBy: { locationName: "asc" }, select: { id: true, locationName: true } }),
  ]);
  const users = rows.map(({ totpEnabledAt, emailOtpEnabledAt, ...u }) => ({
    ...u,
    hasPassword: !noPassword.some((n) => n.id === u.id),
    mfa: !!totpEnabledAt || (!!emailOtpEnabledAt && !!u.email),
  }));
  const mailReady = canSendMail();
  const editing = edit ? users.find((u) => u.id === edit) : undefined;

  return (
    <>
      <PageHeader
        title="ผู้ใช้งาน"
        icon="bi-people"
        subtitle={`${users.length} บัญชี`}
        actions={
          <Link href="/admin/users/import" className="btn btn-outline-primary">
            <i className="bi bi-file-earmark-arrow-up me-2" />
            นำเข้าผู้ใช้ (CSV)
          </Link>
        }
      />
      <div className="row g-4">
        <div className="col-lg-8">
          <div className="card">
            <div className="table-responsive">
              <table className="table table-hover">
                <thead className="table-light">
                  <tr>
                    <th>ผู้ใช้</th>
                    <th>บทบาท</th>
                    <th className="d-none d-md-table-cell">เข้าระบบล่าสุด</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const locked = u.lockedUntil && u.lockedUntil > now;
                    return (
                      <tr key={u.id} className={u.isActive ? undefined : "text-secondary"}>
                        <td>
                          <div className="fw-medium">
                            {personName(u)}
                            {u.id === me.id && <span className="badge text-bg-light border ms-2">คุณ</span>}
                            <DemoBadge show={u.isDemo} />
                          </div>
                          <div className="small text-secondary">
                            {u.username}
                            {u.position && <> · {u.position}</>}
                          </div>
                          {u.email && <div className="small text-secondary text-break">{u.email}</div>}
                        </td>
                        <td>
                          <span className={`badge ${u.role === "ADMIN" ? "text-bg-primary" : "text-bg-light border"}`}>
                            {roleLabel(u.role, t)}
                          </span>
                          {!u.isActive && <span className="badge text-bg-secondary ms-1">ระงับ</span>}
                          {!u.hasPassword && <span className="badge text-bg-warning ms-1">ไม่มีรหัสผ่าน</span>}
                          {locked && <span className="badge text-bg-danger ms-1">ล็อก</span>}
                          {u.mfa && (
                            <span className="badge text-bg-success ms-1" title="เปิดใช้การยืนยันตัวตนหลายขั้นตอน">
                              <i className="bi bi-shield-check me-1" />
                              MFA
                            </span>
                          )}
                          {u.role === "SECTION" && (
                            <div className={`small ${u.section ? "text-secondary" : "text-danger"}`}>
                              {u.section?.locationName ?? `ยังไม่กำหนด${t.section}`}
                            </div>
                          )}
                        </td>
                        <td className="d-none d-md-table-cell small">
                          {thaiDateTime(u.lastLoginAt)}
                          {u._count.sessions > 0 && (
                            <div className="text-secondary">ใช้งานอยู่ {u._count.sessions} เครื่อง</div>
                          )}
                        </td>
                        <td className="text-end text-nowrap">
                          {locked && (
                            <ConfirmAction
                              action={unlockUser.bind(null, u.id)}
                              icon="bi-unlock"
                              variant="outline-warning"
                              confirmVariant="warning"
                              ariaLabel="ปลดล็อก"
                              title="ปลดล็อกบัญชี"
                              body={`ปลดล็อกบัญชี ${u.username} ใช่หรือไม่?`}
                            />
                          )}{" "}
                          {u._count.sessions > 0 && (
                            <>
                              <ConfirmAction
                                action={revokeSessions.bind(null, u.id)}
                                icon="bi-box-arrow-right"
                                variant="outline-danger"
                                ariaLabel="ออกจากระบบทุกเครื่อง"
                                title="ออกจากระบบทุกเครื่อง"
                                body={
                                  u.id === me.id
                                    ? "รวมถึงเครื่องนี้ด้วย คุณจะต้องเข้าสู่ระบบใหม่ ต้องการดำเนินการต่อหรือไม่?"
                                    : `บังคับให้ ${u.username} ออกจากระบบทุกเครื่องทันที (${u._count.sessions} เครื่อง) ใช่หรือไม่?`
                                }
                              />{" "}
                            </>
                          )}
                          {u.mfa && (
                            <>
                              <ConfirmAction
                                action={resetMfa.bind(null, u.id)}
                                icon="bi-shield-x"
                                variant="outline-warning"
                                confirmVariant="warning"
                                ariaLabel="ล้าง MFA"
                                title="ล้าง MFA"
                                body={`ลบการตั้งค่า MFA ทั้งหมดของ ${u.username} (กรณีทำมือถือหาย/เข้าอีเมลไม่ได้) — ผู้ใช้จะเข้าสู่ระบบด้วยรหัสผ่านอย่างเดียวจนกว่าจะตั้งค่าใหม่ ใช่หรือไม่?`}
                              />{" "}
                            </>
                          )}
                          {u.isActive && (
                            <>
                              <PasswordLinkButton id={u.id} username={u.username} />{" "}
                            </>
                          )}
                          {mailReady && u.email && u.isActive && (
                            <>
                              <ConfirmAction
                                action={sendPasswordLink.bind(null, u.id)}
                                icon="bi-envelope-arrow-up"
                                variant="outline-secondary"
                                confirmVariant="primary"
                                ariaLabel="ส่งลิงก์ตั้งรหัสผ่าน"
                                title="ส่งลิงก์ตั้งรหัสผ่าน"
                                body={`ส่งลิงก์ให้ ${u.username} ตั้งรหัสผ่านใหม่เองไปที่ ${u.email} ใช่หรือไม่? (รหัสผ่านเดิมยังใช้ได้จนกว่าผู้ใช้จะตั้งใหม่)`}
                              />{" "}
                            </>
                          )}
                          <Link href={`/admin/users?edit=${u.id}`} className="btn btn-sm btn-outline-primary" aria-label="แก้ไข" title="แก้ไข">
                            <i className="bi bi-pencil" />
                          </Link>
                          {u.id !== me.id && (
                            <>
                              {" "}
                              <ConfirmAction
                                action={deleteUser.bind(null, u.id)}
                                icon="bi-person-x"
                                ariaLabel="ลบผู้ใช้"
                                title="ลบผู้ใช้"
                                typePhrase={u.username}
                                redirectTo={edit === u.id ? "/admin/users" : undefined}
                                body={
                                  <>
                                    <p>
                                      ลบบัญชี <strong>{u.username}</strong> ({personName(u)}) ออกจากระบบถาวร — กู้คืนไม่ได้
                                      (ยกเว้นกู้จากไฟล์สำรอง)
                                    </p>
                                    <div className="small text-secondary">
                                      ประวัติการย้าย/ยืม-คืน/ซ่อม และประวัติการใช้งานยังเก็บชื่อผู้บันทึกไว้เหมือนเดิม ·
                                      ถ้าผู้ใช้อาจกลับมาใช้งาน ให้ “ระงับ” บัญชีแทน
                                    </div>
                                  </>
                                }
                              />
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card">
            <div className="card-header fw-medium">{editing ? `แก้ไข: ${editing.username}` : "เพิ่มผู้ใช้"}</div>
            <div className="card-body">
              {editing ? <EditUserForm key={editing.id} v={editing} sections={sections} /> : <NewUserForm sections={sections} mailReady={mailReady} />}
            </div>
          </div>
          <div className="small text-secondary mt-3">
            <strong>บทบาท:</strong> ผู้ดูแลระบบ = ทุกอย่าง · เจ้าหน้าที่พัสดุ = บันทึก/แก้ไขทะเบียน ย้าย ยืม-คืน ซ่อม ·
            ผู้ตรวจสอบ = ดูข้อมูลทั้งหมดและออกรายงาน · เจ้าหน้าที่{t.section} = เห็นและจัดการได้เฉพาะครุภัณฑ์ของ{t.section}ตนเอง
            (ยืม-คืน แจ้งซ่อม รายงาน) ย้ายข้าม{t.section}ไม่ได้
          </div>
        </div>
      </div>
    </>
  );
}
