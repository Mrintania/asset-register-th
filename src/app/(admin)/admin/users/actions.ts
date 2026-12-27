"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { Role } from "@prisma/client";
import { getSettings, getTerms } from "@/lib/settings";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { ROLES } from "@/lib/labels";
import { hashPassword, hasUsablePassword, NO_PASSWORD, passwordSchema } from "@/lib/password";
import { revokeUserSessions } from "@/lib/session";
import { fail, formToObject, ok, optStr, parseId, reqStr, toActionError, type ActionResult } from "@/lib/action";
import { optEmail, uniqueViolation, usernameSchema } from "@/lib/user-input";
import { canSendMail, sendMail } from "@/lib/mail";
import { issueHandoverLinks, issuePasswordToken, INVITE_HOURS, RESET_MINUTES } from "@/lib/password-token";
import { inviteMail, resetPasswordMail } from "@/lib/email-templates";
import { allowedDomain, googleConfigured } from "@/lib/google";

const profile = z.object({
  displayName: reqStr("ชื่อที่แสดง"),
  rank: optStr(64),
  position: optStr(),
  email: optEmail,
  role: z.enum(ROLES as [string, ...string[]]),
  sectionId: optStr(40),
});

/**
 * Only a SECTION user belongs to a section (it limits what they see); every
 * other role is stored with none, so a later role change can't leave a stale
 * link behind. Empty is allowed: such a user sees nothing until assigned.
 */
async function profileData(p: z.infer<typeof profile>) {
  const role = p.role as Role;
  const sectionId = role === "SECTION" ? p.sectionId : null;
  if (sectionId && !(await prisma.assetLocation.count({ where: { id: sectionId } })))
    throw new z.ZodError([{ code: "custom", path: ["sectionId"], message: `ไม่พบ${(await getTerms()).section}ที่เลือก`, input: "" }]);
  return { ...p, role, sectionId };
}

const PW_MISMATCH = "รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน";

async function activeAdminsExcept(id: string) {
  return prisma.user.count({ where: { role: "ADMIN", isActive: true, id: { not: id } } });
}

/** E-mail a set-password link (invite for a new account, reset otherwise). */
async function mailPasswordLink(u: { id: string; username: string; displayName: string; email: string | null }, invite: boolean) {
  if (!u.email) throw new Error("no email");
  const link = await issuePasswordToken(u.id, invite ? "invite" : "reset");
  const google = googleConfigured() && u.email.endsWith(`@${allowedDomain()}`);
  const brand = await getSettings();
  await sendMail(
    invite
      ? inviteMail(brand, u.email, u.displayName, u.username, link, INVITE_HOURS, google)
      : resetPasswordMail(brand, u.email, u.displayName, link, RESET_MINUTES),
  );
}

export interface PasswordLink {
  username: string;
  url: string;
  hours: number;
}

export async function createUser(fd: FormData): Promise<ActionResult<PasswordLink | undefined>> {
  try {
    const actor = await assertUser("user:manage");
    const raw = formToObject(fd);
    const un = usernameSchema.safeParse(raw.username ?? "");
    if (!un.success) return fail(un.error.issues[0].message, { username: un.error.issues[0].message });
    const username = un.data;
    const p = profile.parse(raw);
    const invite = raw.sendInvite === "on";
    // Without a password the person sets one from a link: e-mailed, or shown
    // to the admin once to hand over.
    let passwordHash = NO_PASSWORD;
    if (raw.password) {
      const pw = passwordSchema([username, p.displayName]).safeParse(raw.password);
      if (!pw.success) return fail(pw.error.issues[0].message, { password: pw.error.issues[0].message });
      const password = pw.data;
      if (raw.passwordConfirm !== password) return fail(PW_MISMATCH, { passwordConfirm: PW_MISMATCH });
      passwordHash = await hashPassword(password);
    }
    if (invite && (!p.email || !canSendMail())) return fail("ส่งอีเมลเชิญไม่ได้: ไม่มีอีเมลหรือระบบยังไม่ได้ตั้งค่าการส่งอีเมล");
    const u = await prisma.user.create({ data: { username, ...(await profileData(p)), passwordHash } });
    await logAudit({
      action: "เพิ่มผู้ใช้",
      entityType: "USER",
      entityId: u.id,
      detail: { username, role: u.role, sectionId: u.sectionId, email: u.email, invite },
      actor,
    });
    revalidatePath("/admin/users");
    revalidatePath("/admin/sections");
    if (invite) {
      try {
        await mailPasswordLink(u, true);
      } catch (err) {
        console.error("[users] invite mail failed", err);
        return ok(`เพิ่มผู้ใช้ ${username} แล้ว แต่ส่งอีเมลเชิญไม่สำเร็จ — ลองกด “ส่งลิงก์ตั้งรหัสผ่าน” อีกครั้ง`);
      }
      return ok(`เพิ่มผู้ใช้ ${username} และส่งอีเมลเชิญไปที่ ${u.email} แล้ว`);
    }
    if (passwordHash !== NO_PASSWORD) return ok(`เพิ่มผู้ใช้ ${username} แล้ว`);
    return ok(`เพิ่มผู้ใช้ ${username} แล้ว — ส่งลิงก์ให้ผู้ใช้ตั้งรหัสผ่าน`, await handoverLink(u, actor));
  } catch (e) {
    return uniqueViolation(e) ?? toActionError(e);
  }
}

export async function updateUser(id: string, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertUser("user:manage");
    id = parseId(id);
    const p = await profileData(profile.parse(formToObject(fd)));
    const isActive = fd.get("isActive") === "on";
    if (id === actor.id && (p.role !== "ADMIN" || !isActive)) return fail("ไม่สามารถลดสิทธิ์หรือระงับบัญชีของตนเองได้");
    const target = await prisma.user.findUnique({ where: { id }, select: { role: true, email: true } });
    if (!target) return fail("ไม่พบผู้ใช้");
    if ((p.role !== "ADMIN" || !isActive) && target.role === "ADMIN" && (await activeAdminsExcept(id)) === 0)
      return fail("ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อย 1 คน");
    const u = await prisma.user.update({
      where: { id },
      // Deactivating revokes existing sessions for good, even if re-enabled later.
      data: { ...p, isActive, ...(isActive ? {} : { sessionVersion: { increment: 1 } }) },
    });
    if (!isActive) await revokeUserSessions(id);
    // A set-password link or e-mail code already sent to the old address must
    // not outlive the correction (mistyped, former owner, compromised mailbox),
    // nor work again when a suspended account is re-enabled.
    if (!isActive || (target.email ?? null) !== (u.email ?? null)) {
      await prisma.passwordToken.deleteMany({ where: { userId: id } });
      await prisma.oneTimeCode.deleteMany({ where: { userId: id } });
    }
    await logAudit({
      action: "แก้ไขผู้ใช้",
      entityType: "USER",
      entityId: id,
      detail: { role: u.role, sectionId: u.sectionId, isActive, email: u.email },
      actor,
    });
    revalidatePath("/admin/users");
    revalidatePath("/admin/sections");
    return ok("บันทึกข้อมูลผู้ใช้แล้ว");
  } catch (e) {
    return uniqueViolation(e) ?? toActionError(e);
  }
}

export async function resetPassword(id: string, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertUser("user:manage");
    id = parseId(id);
    const u = await prisma.user.findUnique({ where: { id } });
    if (!u) return fail("ไม่พบผู้ใช้");
    const parsed = passwordSchema([u.username, u.displayName]).safeParse(String(fd.get("password") ?? ""));
    if (!parsed.success) return fail(parsed.error.issues[0].message, { password: parsed.error.issues[0].message });
    if (fd.get("passwordConfirm") !== parsed.data) return fail(PW_MISMATCH, { passwordConfirm: PW_MISMATCH });
    await prisma.user.update({
      where: { id },
      data: {
        passwordHash: await hashPassword(parsed.data),
        failedLogins: 0,
        lockedUntil: null,
        sessionVersion: { increment: 1 }, // sign out existing sessions
      },
    });
    await revokeUserSessions(id);
    await prisma.passwordToken.deleteMany({ where: { userId: id } });
    await logAudit({ action: "ตั้งรหัสผ่านใหม่", entityType: "USER", entityId: id, detail: { username: u.username }, actor });
    revalidatePath("/admin/users");
    return ok(`ตั้งรหัสผ่านใหม่ให้ ${u.username} แล้ว`);
  } catch (e) {
    return toActionError(e);
  }
}

export async function unlockUser(id: string): Promise<ActionResult> {
  try {
    const actor = await assertUser("user:manage");
    id = parseId(id);
    await prisma.user.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
    await logAudit({ action: "ปลดล็อกผู้ใช้", entityType: "USER", entityId: id, actor });
    revalidatePath("/admin/users");
    return ok("ปลดล็อกบัญชีแล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

/** "Sign out everywhere" for one account (lost device, suspected theft). */
export async function revokeSessions(id: string): Promise<ActionResult> {
  try {
    const actor = await assertUser("user:manage");
    id = parseId(id);
    const u = await prisma.user.findUnique({ where: { id }, select: { username: true } });
    if (!u) return fail("ไม่พบผู้ใช้");
    const { count } = await revokeUserSessions(id);
    await logAudit({
      action: "ออกจากระบบทุกเครื่อง",
      entityType: "SECURITY",
      entityId: id,
      detail: { username: u.username, sessions: count },
      actor,
    });
    revalidatePath("/admin/users");
    return ok(`ออกจากระบบ ${u.username} แล้ว ${count} เครื่อง`);
  } catch (e) {
    return toActionError(e);
  }
}

/** E-mail the user a link to set their own password (no admin-known password). */
export async function sendPasswordLink(id: string): Promise<ActionResult> {
  try {
    const actor = await assertUser("user:manage");
    id = parseId(id);
    if (!canSendMail()) return fail("ระบบยังไม่ได้ตั้งค่าการส่งอีเมล (SMTP)");
    const u = await prisma.user.findUnique({
      where: { id },
      select: { id: true, username: true, displayName: true, email: true, isActive: true, passwordHash: true },
    });
    if (!u) return fail("ไม่พบผู้ใช้");
    if (!u.email) return fail("บัญชีนี้ไม่มีอีเมล");
    if (!u.isActive) return fail("บัญชีถูกระงับ — เปิดใช้งานก่อน");
    const invite = !hasUsablePassword(u.passwordHash);
    await mailPasswordLink(u, invite);
    await logAudit({ action: "ส่งลิงก์ตั้งรหัสผ่าน", entityType: "USER", entityId: id, detail: { username: u.username, invite }, actor });
    return ok(`ส่งลิงก์ตั้งรหัสผ่านไปที่ ${u.email} แล้ว`);
  } catch (e) {
    console.error("[users] password link failed", e);
    return fail("ส่งอีเมลไม่สำเร็จ กรุณาตรวจสอบการตั้งค่า SMTP");
  }
}

async function handoverLink(u: { id: string; username: string; passwordHash: string }, actor: { id: string; displayName: string }): Promise<PasswordLink> {
  const url = (await issueHandoverLinks([{ id: u.id, hasPassword: hasUsablePassword(u.passwordHash) }])).get(u.id)!;
  // The link itself is a credential: it goes to the admin's screen only.
  await logAudit({ action: "สร้างลิงก์ตั้งรหัสผ่าน", entityType: "USER", entityId: u.id, detail: { username: u.username, hours: INVITE_HOURS }, actor });
  return { username: u.username, url, hours: INVITE_HOURS };
}

/** A set-password link for the admin to copy and hand over (works without e-mail). */
export async function createPasswordLink(id: string): Promise<ActionResult<PasswordLink>> {
  try {
    const actor = await assertUser("user:manage");
    id = parseId(id);
    const u = await prisma.user.findUnique({ where: { id }, select: { id: true, username: true, isActive: true, passwordHash: true } });
    if (!u) return fail("ไม่พบผู้ใช้");
    if (!u.isActive) return fail("บัญชีถูกระงับ — เปิดใช้งานก่อน");
    return ok("สร้างลิงก์แล้ว", await handoverLink(u, actor));
  } catch (e) {
    return toActionError(e);
  }
}

/** Lost phone / lost mailbox: remove every second factor so the user can re-enrol. */
export async function resetMfa(id: string): Promise<ActionResult> {
  try {
    const actor = await assertUser("user:manage");
    id = parseId(id);
    const u = await prisma.user.update({
      where: { id },
      data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, emailOtpEnabledAt: null },
      select: { username: true },
    });
    await logAudit({ action: "ล้าง MFA", entityType: "SECURITY", entityId: id, detail: { username: u.username }, actor });
    revalidatePath("/admin/users");
    return ok(`ล้าง MFA ของ ${u.username} แล้ว — ผู้ใช้ต้องตั้งค่าใหม่ที่หน้า “บัญชีของฉัน”`);
  } catch (e) {
    return toActionError(e);
  }
}

/**
 * Delete an account for good. History survives: movements, maintenance and
 * audit rows keep the display-name snapshot they were written with (their
 * user link becomes empty), and sign-in state goes with the account. Prefer
 * deactivating when the person may come back.
 */
export async function deleteUser(id: string): Promise<ActionResult> {
  try {
    const actor = await assertUser("user:manage");
    id = parseId(id);
    if (id === actor.id) return fail("ไม่สามารถลบบัญชีของตนเองได้");
    const u = await prisma.user.findUnique({
      where: { id },
      select: { username: true, displayName: true, role: true, isActive: true, email: true, sectionId: true },
    });
    if (!u) return fail("ไม่พบผู้ใช้ อาจถูกลบไปแล้ว");
    if (u.role === "ADMIN" && u.isActive && (await activeAdminsExcept(id)) === 0)
      return fail("ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อย 1 คน");
    await prisma.user.delete({ where: { id } });
    await logAudit({
      action: "ลบผู้ใช้",
      entityType: "USER",
      entityId: id,
      detail: { username: u.username, displayName: u.displayName, role: u.role, email: u.email, sectionId: u.sectionId },
      actor,
    });
    revalidatePath("/admin/users");
    revalidatePath("/admin/sections");
    return ok(`ลบผู้ใช้ ${u.username} แล้ว`);
  } catch (e) {
    return toActionError(e);
  }
}
