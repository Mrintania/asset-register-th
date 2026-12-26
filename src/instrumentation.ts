// Runs once when the Next.js server starts (not during `next build`).
// Starts the daily on-server backup (src/lib/backup-schedule.ts) in the
// production process only; BACKUP_AUTO=off turns it off entirely.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production" || process.env.BACKUP_AUTO === "off") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const [{ startBackupScheduler }, { prisma }] = await Promise.all([import("@/lib/backup-schedule"), import("@/lib/db")]);
  startBackupScheduler(prisma);
}
