import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { withUser } from "@/lib/route";
import { logAudit } from "@/lib/audit";
import { adoptUpload, BackupError, receiveUpload } from "@/lib/backup";

const MAX_MB = Number(process.env.BACKUP_MAX_UPLOAD_MB) || 1024;

const json = (ok: boolean, message: string, status = ok ? 200 : 400) =>
  Response.json({ ok, message }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Route Handlers get no Server Action origin check, so do it here: only a page
 * of this site may post a backup (the session cookie alone isn't enough).
 */
function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set([req.nextUrl.origin]);
  for (const u of [process.env.BASE_URL, process.env.AUTH_URL])
    if (u)
      try {
        allowed.add(new URL(u).origin);
      } catch {}
  return allowed.has(origin);
}

// Import, step 1: the raw .tar.gz is the request body (not multipart). It is
// streamed to disk, verified end to end, and kept as an "upload" backup —
// restoring it is a separate, confirmed step on the backup page.
export const POST = withUser<unknown>(
  "backup:manage",
  { limit: { key: "backup:upload", max: 10, windowMs: 60 * 60_000 } },
  async (req, user) => {
    if (!sameOrigin(req)) return json(false, "คำขอไม่ถูกต้อง", 403);
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_MB * 1024 * 1024) return json(false, `ไฟล์ใหญ่เกิน ${MAX_MB} MB`, 413);
    if (!req.body) return json(false, "ไม่พบไฟล์");
    try {
      const tmp = await receiveUpload(req.body, MAX_MB * 1024 * 1024);
      const b = await adoptUpload(prisma, tmp);
      await logAudit({
        action: "อัปโหลดไฟล์สำรอง",
        entityType: "BACKUP",
        entityId: b.name,
        detail: { size: b.size, from: b.manifest?.createdAt, appVersion: b.manifest?.appVersion },
        actor: user,
      });
      return json(true, `อัปโหลดและตรวจสอบไฟล์แล้ว (${b.name}) — กด “กู้คืน” ที่รายการเพื่อนำข้อมูลเข้าระบบ`);
    } catch (e) {
      if (e instanceof BackupError) return json(false, e.message);
      throw e;
    }
  },
);
