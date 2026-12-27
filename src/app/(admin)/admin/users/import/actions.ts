"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getSettings, getTerms } from "@/lib/settings";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { fail, ok, toActionError } from "@/lib/action";
import { NO_PASSWORD } from "@/lib/password";
import { IMPORT_MAX_BYTES, parseUserImport, type ImportIssue } from "@/lib/user-import";
import { canSendMail, sendMail } from "@/lib/mail";
import { decodeCsv } from "@/lib/csv";
import { INVITE_HOURS, issueHandoverLinks, issuePasswordToken } from "@/lib/password-token";
import { inviteMail } from "@/lib/email-templates";
import { allowedDomain, googleConfigured } from "@/lib/google";
import { uniqueViolation } from "@/lib/user-input";

export interface PreviewRow {
  line: number;
  username: string;
  email: string | null;
  name: string;
  role: string;
  section: string | null;
}

export interface ImportResult {
  rows: PreviewRow[];
  issues: ImportIssue[];
  imported?: number;
  /** For the users who get no invite by e-mail, to hand over. Shown once. */
  links?: { username: string; name: string; url: string }[];
  hours?: number;
}

/** Like ActionResult, but a failed check still carries the per-row report. */
export type ImportResponse = { ok: boolean; message: string; data?: ImportResult };

/**
 * mode=check: validate only. mode=import: validate again (the file may have
 * changed) and create every row in one transaction — all or nothing.
 */
export async function importUsersAction(fd: FormData): Promise<ImportResponse> {
  try {
    const actor = await assertUser("user:manage");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return fail("กรุณาเลือกไฟล์ CSV");
    if (file.size > IMPORT_MAX_BYTES) return fail("ไฟล์ใหญ่เกิน 512 KB");
    if (!/\.csv$/i.test(file.name)) return fail("รองรับเฉพาะไฟล์ .csv (ใน Excel: บันทึกเป็น → CSV UTF-8)");
    const text = decodeCsv(await file.arrayBuffer());
    if (text === null)
      return fail("อ่านภาษาไทยในไฟล์ไม่ได้ — ใน Excel ให้บันทึกเป็นชนิด “CSV UTF-8 (Comma delimited)”");

    const [sections, users] = await Promise.all([
      prisma.assetLocation.findMany({ select: { id: true, code: true, locationName: true } }),
      prisma.user.findMany({ select: { username: true, email: true } }),
    ]);
    const parsed = parseUserImport(text, sections, {
      usernames: new Set(users.map((u) => u.username)),
      emails: new Set(users.flatMap((u) => (u.email ? [u.email] : []))),
    }, await getTerms());
    const preview = (parsed.rows ?? []).map((r) => ({
      line: r.line,
      username: r.username,
      email: r.email,
      name: [r.rank, r.displayName].filter(Boolean).join(" "),
      role: r.role,
      section: r.sectionName,
    }));
    if (!parsed.ok) return { ok: false, message: parsed.message, data: { rows: preview, issues: parsed.issues } };

    if (fd.get("mode") !== "import") return ok(`ตรวจสอบผ่าน พร้อมนำเข้า ${preview.length} คน`, { rows: preview, issues: [] });

    const invite = fd.get("sendInvite") === "on" && canSendMail();
    const created = await prisma.$transaction(
      parsed.rows.map((r) =>
        prisma.user.create({
          data: {
            username: r.username,
            email: r.email,
            rank: r.rank,
            displayName: r.displayName,
            position: r.position,
            role: r.role,
            sectionId: r.role === "SECTION" ? r.sectionId : null,
            passwordHash: NO_PASSWORD,
          },
          select: { id: true, username: true, displayName: true, email: true },
        }),
      ),
    );
    await logAudit({
      action: "นำเข้าผู้ใช้",
      entityType: "USER",
      detail: { count: created.length, file: file.name.slice(0, 100), invite, usernames: created.map((u) => u.username).slice(0, 100), links: created.filter((u) => !invite || !u.email).length },
      actor,
    });
    if (invite) after(() => sendInvites(created, actor));
    const byHand = created.filter((u) => !invite || !u.email);
    const urls = await issueHandoverLinks(byHand.map((u) => ({ id: u.id, hasPassword: false })));
    const links = byHand.map((u) => ({ username: u.username, name: u.displayName, url: urls.get(u.id)! }));
    revalidatePath("/admin/users");
    revalidatePath("/admin/sections");
    return ok(
      invite
        ? `นำเข้าผู้ใช้ ${created.length} คนแล้ว ระบบกำลังส่งอีเมลเชิญตั้งรหัสผ่าน`
        : `นำเข้าผู้ใช้ ${created.length} คนแล้ว`,
      { rows: preview, issues: [], imported: created.length, links, hours: INVITE_HOURS },
    );
  } catch (e) {
    return uniqueViolation(e) ?? toActionError(e);
  }
}

/** After the response: one invite per user, sequentially (gentle on SMTP limits). */
async function sendInvites(users: { id: string; username: string; displayName: string; email: string | null }[], actor: { id: string; displayName: string }) {
  const google = googleConfigured();
  const domain = allowedDomain();
  let sent = 0;
  const failed: string[] = [];
  for (const u of users) {
    if (!u.email) continue;
    try {
      const link = await issuePasswordToken(u.id, "invite");
      await sendMail(inviteMail(await getSettings(), u.email, u.displayName, u.username, link, INVITE_HOURS, google && u.email.endsWith(`@${domain}`)));
      sent++;
    } catch (err) {
      console.error(`[import] invite to ${u.username} failed`, err);
      failed.push(u.username);
    }
  }
  await logAudit({ action: "ส่งอีเมลเชิญ (นำเข้า)", entityType: "USER", detail: { sent, failed }, actor });
}
