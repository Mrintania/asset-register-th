"use server";

import { z } from "zod";
import { getSettings } from "@/lib/settings";
import { prisma } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { requestContext } from "@/lib/request-context";
import { canSendMail, sendMailInBackground } from "@/lib/mail";
import { issuePasswordToken, RESET_MINUTES } from "@/lib/password-token";
import { resetPasswordMail } from "@/lib/email-templates";

// One answer whether or not the account exists, so this form can't be used
// to discover usernames or e-mail addresses.
const SENT = "หากข้อมูลตรงกับบัญชีที่มีอีเมลลงทะเบียนไว้ ระบบได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลนั้นแล้ว (ใช้ได้ 30 นาที) กรุณาตรวจสอบกล่องจดหมายและโฟลเดอร์สแปม";

export async function requestResetAction(fd: FormData): Promise<ActionResult> {
  const id = z.string().trim().toLowerCase().min(1).max(191).safeParse(fd.get("identifier"));
  if (!id.success) return fail("กรุณากรอกชื่อผู้ใช้หรืออีเมล", { identifier: "กรุณากรอกชื่อผู้ใช้หรืออีเมล" });
  if (!canSendMail()) return fail("ระบบยังไม่ได้ตั้งค่าการส่งอีเมล กรุณาติดต่อผู้ดูแลระบบ");

  const { ip } = await requestContext();
  const byIp = rateLimit(`reset:ip:${ip ?? "local"}`, 10, 15 * 60_000);
  const byId = rateLimit(`reset:id:${id.data}`, 3, 15 * 60_000);
  if (!byIp.ok || !byId.ok) {
    if (byIp.firstBlock || byId.firstBlock)
      await logAudit({ action: "จำกัดการขอตั้งรหัสผ่าน", entityType: "SECURITY", detail: { identifier: id.data }, actor: null });
    return fail("ขอบ่อยเกินไป กรุณารอ 15 นาที");
  }

  const user = await prisma.user.findFirst({
    where: { OR: [{ username: id.data }, { email: id.data }] },
    select: { id: true, username: true, displayName: true, email: true, isActive: true, isDemo: true },
  });
  if (user?.isActive && user.email && !user.isDemo) {
    const link = await issuePasswordToken(user.id, "reset");
    sendMailInBackground(resetPasswordMail(await getSettings(), user.email, user.displayName, link, RESET_MINUTES), "reset link");
    await logAudit({ action: "ขอตั้งรหัสผ่านใหม่", entityType: "AUTH", entityId: user.id, detail: { username: user.username }, actor: null });
  } else {
    await logAudit({
      action: "ขอตั้งรหัสผ่านใหม่ไม่สำเร็จ",
      entityType: "AUTH",
      entityId: user?.id ?? null,
      detail: { identifier: id.data, reason: !user ? "unknown" : !user.isActive ? "inactive" : "no_email" },
      actor: null,
    });
  }
  return ok(SENT);
}
