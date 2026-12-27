import "server-only";
import { readdir } from "node:fs/promises";
import type { PrismaClient } from "@prisma/client";
import { logAudit } from "@/lib/audit";
import { BACKUP_NAME_RE, BackupError, backupDir, bangkokStamp, createBackup, exclusive, pruneBackups } from "@/lib/backup";

// Daily automatic backup, kept on the server. Runs inside the app process
// (exactly one app process is supported), started from
// src/instrumentation.ts. A tick every 10 minutes takes today's backup once
// the configured Bangkok hour has passed, so a server that was down at that
// hour catches up when it comes back.

export interface BackupSchedule {
  enabled: boolean;
  /** Bangkok hour (0–23) after which the day's backup is taken. */
  hour: number;
  /** Automatic and pre-restore backups older than this are deleted. */
  keepDays: number;
  includeFiles: boolean;
}

export const SCHEDULE_DEFAULTS: BackupSchedule = { enabled: true, hour: 2, keepDays: 30, includeFiles: false };

const KEYS = {
  enabled: "backup.autoEnabled",
  hour: "backup.autoHour",
  keepDays: "backup.keepDays",
  includeFiles: "backup.autoFiles",
} as const;

const SYSTEM = { id: null, displayName: "ระบบ (สำรองอัตโนมัติ)" };
/** Audit action, also read by the status page. */
export const BACKUP_FAILED = "สำรองข้อมูลอัตโนมัติล้มเหลว";
const TICK_MS = 10 * 60_000;
const RETRY_AFTER_FAILURE_MS = 60 * 60_000;

type Db = PrismaClient;

export async function getSchedule(db: Db): Promise<BackupSchedule> {
  const rows = await db.assetSetting.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const int = (s: string | undefined, min: number, max: number, dflt: number) => {
    const n = Number(s);
    return s !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : dflt;
  };
  return {
    enabled: v[KEYS.enabled] === undefined ? SCHEDULE_DEFAULTS.enabled : v[KEYS.enabled] === "true",
    hour: int(v[KEYS.hour], 0, 23, SCHEDULE_DEFAULTS.hour),
    keepDays: int(v[KEYS.keepDays], 1, 365, SCHEDULE_DEFAULTS.keepDays),
    includeFiles: v[KEYS.includeFiles] === undefined ? SCHEDULE_DEFAULTS.includeFiles : v[KEYS.includeFiles] === "true",
  };
}

export async function saveSchedule(db: Db, s: BackupSchedule): Promise<void> {
  const data: [string, string][] = [
    [KEYS.enabled, String(s.enabled)],
    [KEYS.hour, String(s.hour)],
    [KEYS.keepDays, String(s.keepDays)],
    [KEYS.includeFiles, String(s.includeFiles)],
  ];
  await db.$transaction(
    data.map(([key, value]) => db.assetSetting.upsert({ where: { key }, create: { key, value }, update: { value } })),
  );
}

async function hasAutoBackupOn(date: string, dir: string): Promise<boolean> {
  const names = await readdir(dir).catch(() => [] as string[]);
  return names.some((n) => {
    const m = n.match(BACKUP_NAME_RE);
    return m?.[1] === date && m[4] === "auto";
  });
}

const g = globalThis as unknown as { __eduBackupTimer?: NodeJS.Timeout; __eduBackupFailedAt?: number };

/** One scheduler tick. Returns the new backup's name, or null when nothing was due. */
export async function runScheduledBackup(db: Db, now = new Date(), dir = backupDir()): Promise<string | null> {
  const s = await getSchedule(db);
  if (!s.enabled) return null;
  const { date, hour } = bangkokStamp(now);
  if (hour < s.hour || (await hasAutoBackupOn(date, dir))) return null;
  if (g.__eduBackupFailedAt && now.getTime() - g.__eduBackupFailedAt < RETRY_AFTER_FAILURE_MS) return null;
  try {
    const b = await exclusive("สำรองข้อมูล", () => createBackup(db, { label: "auto", includeFiles: s.includeFiles, dir }));
    g.__eduBackupFailedAt = undefined;
    const pruned = await pruneBackups(s.keepDays, dir, now.getTime());
    await logAudit({
      action: "สำรองข้อมูลอัตโนมัติ",
      entityType: "BACKUP",
      entityId: b.name,
      detail: { size: b.size, files: b.manifest?.files ?? 0, pruned: pruned.length },
      actor: SYSTEM,
    });
    return b.name;
  } catch (e) {
    if (e instanceof BackupError) return null; // another backup/restore is running — next tick
    g.__eduBackupFailedAt = now.getTime();
    await logAudit({ action: BACKUP_FAILED, entityType: "BACKUP", detail: String(e).slice(0, 500), actor: SYSTEM });
    throw e;
  }
}

export function startBackupScheduler(db: Db): void {
  if (g.__eduBackupTimer) return;
  const tick = () => {
    runScheduledBackup(db).catch((e) => console.error("[backup] scheduled backup failed", e));
  };
  g.__eduBackupTimer = setInterval(tick, TICK_MS);
  g.__eduBackupTimer.unref();
  setTimeout(tick, 60_000).unref();
  console.log("[backup] daily backup scheduler started");
}
