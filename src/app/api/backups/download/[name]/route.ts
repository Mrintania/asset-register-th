import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { withUser } from "@/lib/route";
import { logAudit } from "@/lib/audit";
import { BACKUP_NAME_RE, backupPath } from "@/lib/backup";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

// Export: download a stored backup (admins only). Streamed — archives with
// photos can be far larger than the process heap.
export const GET = withUser<RouteContext<"/api/backups/download/[name]">>(
  "backup:manage",
  { limit: { key: "backup:download", max: 20, windowMs: 60_000 } },
  async (_req, user, ctx) => {
    const { name } = await ctx.params;
    if (!BACKUP_NAME_RE.test(name)) return notFound();
    const file = backupPath(name);
    const s = await stat(file).catch(() => null);
    if (!s?.isFile()) return notFound();
    await logAudit({ action: "ดาวน์โหลดไฟล์สำรอง", entityType: "BACKUP", entityId: name, detail: { size: s.size }, actor: user });
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": "application/gzip",
        "Content-Length": String(s.size),
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
