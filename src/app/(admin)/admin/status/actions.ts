"use server";

import { z } from "zod";
import { fail, formToObject, ok, toActionError, type ActionResult } from "@/lib/action";
import { logAudit } from "@/lib/audit";
import { testMail } from "@/lib/email-templates";
import { assertUser } from "@/lib/guard";
import { mailConfigured, mailErrorHint, sendMail } from "@/lib/mail";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { optEmail } from "@/lib/user-input";

const schema = z.object({ to: optEmail });

export async function sendTestMail(fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertUser("settings:write");
    if (!mailConfigured()) return fail("ระบบยังไม่ได้ตั้งค่าการส่งอีเมล (SMTP)");
    const { to } = schema.parse(formToObject(fd));
    if (!to) return fail("กรุณากรอกอีเมลปลายทาง", { to: "กรุณากรอกอีเมลปลายทาง" });
    if (!rateLimit(`mail:test:${actor.id}`, 5, 10 * 60_000).ok) return fail("ส่งทดสอบบ่อยเกินไป กรุณารอสักครู่");
    let hint = "";
    try {
      await sendMail(testMail(await getSettings(), to));
    } catch (e) {
      console.error("[status] test mail failed", e);
      hint = mailErrorHint(e);
    }
    await logAudit({ action: "ทดสอบส่งอีเมล", entityType: "SETTINGS", detail: { to, ok: !hint }, actor });
    return hint ? fail(hint) : ok(`ส่งไปที่ ${to} แล้ว — ตรวจกล่องจดหมายและโฟลเดอร์สแปม`);
  } catch (e) {
    return toActionError(e);
  }
}
