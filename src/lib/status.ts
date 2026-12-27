import "server-only";
import type { PrismaClient } from "@prisma/client";
import { latestBackup } from "@/lib/backup";
import { BACKUP_FAILED, getSchedule } from "@/lib/backup-schedule";
import { mailConfigured, siteUrl } from "@/lib/mail";
import { readiness, type Check } from "@/lib/setup";
import { bytes, thaiDateTime } from "@/lib/thai-date";

// A daily backup that is this late has missed its turn, even after a restart.
const OVERDUE_MS = 36 * 3600_000;

async function backupCheck(db: PrismaClient, now: Date): Promise<Check> {
  const label = "ไฟล์สำรองล่าสุด";
  const [last, schedule, failure] = await Promise.all([
    latestBackup().catch(() => null),
    getSchedule(db),
    db.auditLog.findFirst({ where: { action: BACKUP_FAILED }, orderBy: { timestamp: "desc" }, select: { timestamp: true } }),
  ]);
  const when = last && new Date(last.manifest?.createdAt ?? last.createdAt);
  const text = when ? `${label} ${thaiDateTime(when)} · ${bytes(last.size)}` : `${label}: ยังไม่มี`;
  if (failure && (!when || failure.timestamp > when))
    return { label: text, state: "fail", hint: `สำรองอัตโนมัติล้มเหลวเมื่อ ${thaiDateTime(failure.timestamp)} ตรวจพื้นที่ดิสก์ แล้วลองสำรองเองที่หน้าสำรองข้อมูล` };
  if (last && !last.manifest) return { label: text, state: "fail", hint: "ไฟล์เสียหาย เปิดอ่านไม่ได้ ให้สำรองใหม่" };
  if (!schedule.enabled) return { label: text, state: "warn", hint: "ปิดการสำรองอัตโนมัติอยู่" };
  if (!when) return { label: text, state: "warn", hint: `ระบบจะสำรองเองทุกวันหลัง ${schedule.hour}.00 น.` };
  if (now.getTime() - when.getTime() > OVERDUE_MS) return { label: text, state: "warn", hint: "เก่ากว่าหนึ่งวันครึ่ง ทั้งที่ตั้งให้สำรองทุกวัน" };
  return { label: text, state: "ok" };
}

function addressCheck(): Check {
  const url = siteUrl();
  if (new URL(url).hostname !== "localhost") return { label: `ที่อยู่เว็บ ${url}`, state: "ok" };
  return { label: `ที่อยู่เว็บ ${url}`, state: "warn", hint: "ลิงก์ตั้งรหัสผ่านและป้าย QR จะเปิดจากเครื่องอื่นไม่ได้ ให้ผู้ดูแลเครื่องตั้งที่อยู่ด้วย ./manage.sh set-address" };
}

function mailCheck(): Check {
  if (!mailConfigured()) return { label: "อีเมล: ไม่ได้ตั้งค่า", state: "ok", hint: "ไม่บังคับ — คัดลอกลิงก์ตั้งรหัสผ่านให้ผู้ใช้ได้ที่หน้าผู้ใช้งาน" };
  return { label: `อีเมลส่งผ่าน ${process.env.SMTP_HOST}:${Number(process.env.SMTP_PORT) || 587}`, state: "ok", hint: "กดส่งทดสอบเพื่อยืนยันว่าใช้งานได้จริง" };
}

/** Everything the status page lists; one failing part never hides the others. */
export async function systemStatus(db: PrismaClient, now = new Date()): Promise<Check[]> {
  const backup = backupCheck(db, now).catch((): Check => ({ label: "ไฟล์สำรองล่าสุด", state: "fail", hint: "ตรวจไม่ได้" }));
  return [...(await readiness(db)), await backup, addressCheck(), mailCheck()];
}
