import { prisma } from "@/lib/db";
import { APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

// Used after each upgrade: the new process must
// report the tag being deployed AND reach the database, or the deploy rolls back.
export async function GET() {
  let db = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = true;
  } catch {}
  return Response.json(
    { ok: db, version: APP_VERSION, db },
    { status: db ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
