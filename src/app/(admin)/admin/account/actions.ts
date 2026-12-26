"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { getSettings, shortName } from "@/lib/settings";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { fail, ok, toActionError, type ActionResult } from "@/lib/action";
import { encryptField } from "@/lib/crypto";
import { newTotpSecret, otpauthUri } from "@/lib/totp";
import { checkEmailCode, checkUserTotp, sendEmailCode } from "@/lib/mfa";
import { canSendMail, maskEmail } from "@/lib/mail";
import { hashPassword, hasUsablePassword, passwordSchema, verifyPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rate-limit";
import { checkStepUp, STEP_UP_EMAIL, stepUpFor, STEP_UP_SELECT, type StepUp } from "@/lib/step-up";

// Self-service security settings for the signed-in user. Every role may use
// them ("asset:read" is held by all roles); each action only touches the
// caller's own row.

const ENROLL_EMAIL = "enroll-email";
const PW_MISMATCH = "รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน";
const BAD_CODE = "รหัสไม่ถูกต้องหรือหมดอายุ";

async function me() {
  const user = await assertUser("asset:read");
  return user;
}

/** Brute-force fence for code/password checks on this page. */
function tooMany(userId: string): boolean {
  return !rateLimit(`account:verify:${userId}`, 10, 15 * 60_000).ok;
}

const codeOf = (fd: FormData) => String(fd.get("code") ?? "").replace(/\s/g, "").slice(0, 12);

const BAD_PASSWORD = "รหัสผ่านปัจจุบันไม่ถูกต้อง";

/** Failed re-authentication, pointed at the field the form showed. */
function stepUpFailed(req: StepUp): ActionResult<never> {
  return req.kind === "password"
    ? fail(BAD_PASSWORD, { currentPassword: BAD_PASSWORD })
    : fail(BAD_CODE, { code: BAD_CODE });
}

/** Outstanding set-password links die with the credential they would replace. */
async function revokePasswordLinks(userId: string): Promise<void> {
  await prisma.passwordToken.deleteMany({ where: { userId } });
}

export async function changePasswordAction(fd: FormData): Promise<ActionResult> {
  try {
    const user = await me();
    if (tooMany(user.id)) return fail("ลองบ่อยเกินไป กรุณารอ 15 นาที");
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { username: true, displayName: true, ...STEP_UP_SELECT },
    });
    if (hasUsablePassword(u.passwordHash)) {
      const current = String(fd.get("currentPassword") ?? "");
      if (!current || current.length > 128 || !(await verifyPassword(u.passwordHash, current)))
        return fail(BAD_PASSWORD, { currentPassword: BAD_PASSWORD });
    } else {
      // No password yet (Google-only or invited): adding one is a new first
      // factor, so an account with MFA must prove a second factor first.
      const step = await checkStepUp(user.id, fd);
      if (!step.ok) return stepUpFailed(step.req);
    }
    const parsed = passwordSchema([u.username, u.displayName, u.email?.split("@")[0] ?? ""]).safeParse(String(fd.get("password") ?? ""));
    if (!parsed.success) return fail(parsed.error.issues[0].message, { password: parsed.error.issues[0].message });
    if (fd.get("passwordConfirm") !== parsed.data) return fail(PW_MISMATCH, { passwordConfirm: PW_MISMATCH });
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(parsed.data) } });
    await revokePasswordLinks(user.id);
    // Other browsers are signed out; this one stays signed in.
    const { count } = await prisma.userSession.deleteMany({ where: { userId: user.id, id: { not: user.sessionId } } });
    await logAudit({ action: "เปลี่ยนรหัสผ่าน", entityType: "USER", entityId: user.id, detail: { otherSessionsRevoked: count }, actor: user });
    return ok(count ? `เปลี่ยนรหัสผ่านแล้ว และออกจากระบบเครื่องอื่น ${count} เครื่อง` : "เปลี่ยนรหัสผ่านแล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

// ─── TOTP ───────────────────────────────────────────────────────────────────

export async function startTotpAction(fd: FormData): Promise<ActionResult<{ secret: string; qr: string }>> {
  try {
    const user = await me();
    if (tooMany(user.id)) return fail("ลองบ่อยเกินไป กรุณารอ 15 นาที");
    const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { totpEnabledAt: true, username: true } });
    if (u.totpEnabledAt) return fail("เปิดใช้แอป Authenticator อยู่แล้ว");
    // The new secret is shown to whoever asks, so the caller must prove it
    // is the owner (password, or the existing e-mail factor).
    const step = await checkStepUp(user.id, fd);
    if (!step.ok) return stepUpFailed(step.req);
    const secret = newTotpSecret();
    // Pending until confirmed with a code; replaces any unfinished attempt.
    await prisma.user.update({ where: { id: user.id }, data: { totpSecret: encryptField(secret), totpLastStep: null } });
    const uri = otpauthUri(secret, u.username, shortName(await getSettings()));
    const qr = await QRCode.toDataURL(uri, { errorCorrectionLevel: "M", margin: 1, width: 220 });
    return ok("สแกน QR ด้วยแอป Authenticator แล้วกรอกรหัสเพื่อยืนยัน", { secret, qr });
  } catch (e) {
    return toActionError(e);
  }
}

export async function confirmTotpAction(fd: FormData): Promise<ActionResult> {
  try {
    const user = await me();
    if (tooMany(user.id)) return fail("ลองบ่อยเกินไป กรุณารอ 15 นาที");
    if (!(await checkUserTotp(user.id, codeOf(fd), false))) return fail(BAD_CODE, { code: BAD_CODE });
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabledAt: new Date() } });
    await logAudit({ action: "เปิดใช้ MFA (Authenticator)", entityType: "USER", entityId: user.id, actor: user });
    revalidatePath("/admin/account");
    return ok("เปิดใช้การยืนยันตัวตนด้วยแอป Authenticator แล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

export async function disableTotpAction(fd: FormData): Promise<ActionResult> {
  try {
    const user = await me();
    if (tooMany(user.id)) return fail("ลองบ่อยเกินไป กรุณารอ 15 นาที");
    // Proving possession of the authenticator is required to remove it.
    if (!(await checkUserTotp(user.id, codeOf(fd)))) return fail(BAD_CODE, { code: BAD_CODE });
    await prisma.user.update({ where: { id: user.id }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null } });
    await logAudit({ action: "ปิด MFA (Authenticator)", entityType: "USER", entityId: user.id, actor: user });
    revalidatePath("/admin/account");
    return ok("ปิดการใช้แอป Authenticator แล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

// ─── E-mail OTP ───────────────────────────────────────────────────────────

export async function sendEnrollCodeAction(): Promise<ActionResult> {
  try {
    const user = await me();
    if (!canSendMail()) return fail("ระบบยังไม่ได้ตั้งค่าการส่งอีเมล");
    const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, email: true, displayName: true } });
    if (!u.email) return fail("บัญชีนี้ยังไม่มีอีเมล — ขอให้ผู้ดูแลระบบเพิ่มอีเมลก่อน");
    if (!rateLimit(`account:send:${user.id}`, 5, 15 * 60_000).ok) return fail("ขอรหัสบ่อยเกินไป กรุณารอ 15 นาที");
    const r = await sendEmailCode(u, ENROLL_EMAIL, "enroll");
    if (!r.ok) return fail(r.reason === "too_soon" ? "เพิ่งส่งรหัสไปแล้ว กรุณารอ 1 นาที" : "ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่");
    return ok(`ส่งรหัสไปที่ ${maskEmail(u.email)} แล้ว`);
  } catch (e) {
    return toActionError(e);
  }
}

export async function confirmEmailOtpAction(fd: FormData): Promise<ActionResult> {
  try {
    const user = await me();
    if (tooMany(user.id)) return fail("ลองบ่อยเกินไป กรุณารอ 15 นาที");
    if (!(await checkEmailCode(user.id, ENROLL_EMAIL, codeOf(fd)))) return fail(BAD_CODE, { code: BAD_CODE });
    await prisma.user.update({ where: { id: user.id }, data: { emailOtpEnabledAt: new Date() } });
    await logAudit({ action: "เปิดใช้ MFA (อีเมล)", entityType: "USER", entityId: user.id, actor: user });
    revalidatePath("/admin/account");
    return ok("เปิดใช้รหัสยืนยันทางอีเมลแล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

export async function disableEmailOtpAction(fd: FormData): Promise<ActionResult> {
  try {
    const user = await me();
    if (tooMany(user.id)) return fail("ลองบ่อยเกินไป กรุณารอ 15 นาที");
    // Same rule as disableTotpAction: removing a factor needs a code from one.
    const step = await checkStepUp(user.id, fd);
    if (!step.ok) return stepUpFailed(step.req);
    await prisma.user.update({ where: { id: user.id }, data: { emailOtpEnabledAt: null } });
    await logAudit({ action: "ปิด MFA (อีเมล)", entityType: "USER", entityId: user.id, actor: user });
    revalidatePath("/admin/account");
    return ok("ปิดรหัสยืนยันทางอีเมลแล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

// ─── Step-up ──────────────────────────────────────────────────────────────

/** E-mail a code that confirms a security change (when e-mail OTP is on). */
export async function sendStepUpCodeAction(): Promise<ActionResult> {
  try {
    const user = await me();
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, displayName: true, ...STEP_UP_SELECT },
    });
    const req = stepUpFor(u);
    if (req.kind !== "factor" || !req.email || !u.email) return fail("บัญชีนี้ไม่ได้เปิดใช้รหัสยืนยันทางอีเมล");
    if (!rateLimit(`account:send:${user.id}`, 5, 15 * 60_000).ok) return fail("ขอรหัสบ่อยเกินไป กรุณารอ 15 นาที");
    const r = await sendEmailCode(u, STEP_UP_EMAIL, "verify");
    if (!r.ok) return fail(r.reason === "too_soon" ? "เพิ่งส่งรหัสไปแล้ว กรุณารอ 1 นาที" : "ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่");
    return ok(`ส่งรหัสไปที่ ${maskEmail(u.email)} แล้ว`);
  } catch (e) {
    return toActionError(e);
  }
}
