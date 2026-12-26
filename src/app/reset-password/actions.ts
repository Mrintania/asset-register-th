"use server";

import { prisma } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action";
import { logAudit } from "@/lib/audit";
import { hashPassword, passwordSchema } from "@/lib/password";
import { consumePasswordToken, findPasswordToken } from "@/lib/password-token";
import { revokeUserSessions } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { requestContext } from "@/lib/request-context";

const INVALID = "ลิงก์ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว กรุณาขอลิงก์ใหม่";
const PW_MISMATCH = "รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน";

export async function resetPasswordAction(fd: FormData): Promise<ActionResult> {
  const { ip } = await requestContext();
  if (!rateLimit(`reset-submit:ip:${ip ?? "local"}`, 20, 15 * 60_000).ok) return fail("ขอบ่อยเกินไป กรุณารอสักครู่");

  const t = await findPasswordToken(String(fd.get("token") ?? ""));
  if (!t) return fail(INVALID);
  const u = t.user;
  const parsed = passwordSchema([u.username, u.displayName, u.email?.split("@")[0] ?? ""]).safeParse(String(fd.get("password") ?? ""));
  if (!parsed.success) return fail(parsed.error.issues[0].message, { password: parsed.error.issues[0].message });
  if (fd.get("passwordConfirm") !== parsed.data) return fail(PW_MISMATCH, { passwordConfirm: PW_MISMATCH });

  const passwordHash = await hashPassword(parsed.data);
  if (!(await consumePasswordToken(t.id))) return fail(INVALID);
  await prisma.user.update({
    where: { id: u.id },
    data: { passwordHash, failedLogins: 0, lockedUntil: null, sessionVersion: { increment: 1 } },
  });
  await revokeUserSessions(u.id);
  // Any other outstanding link for this account is now stale.
  await prisma.passwordToken.deleteMany({ where: { userId: u.id } });
  await logAudit({
    action: t.purpose === "invite" ? "ตั้งรหัสผ่านครั้งแรก" : "ตั้งรหัสผ่านใหม่ด้วยลิงก์อีเมล",
    entityType: "AUTH",
    entityId: u.id,
    detail: { username: u.username },
    actor: { id: u.id, displayName: u.displayName },
  });
  return ok("ตั้งรหัสผ่านเรียบร้อยแล้ว");
}
