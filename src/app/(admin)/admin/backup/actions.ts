"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { fail, ok, toActionError, type ActionResult } from "@/lib/action";
import { BackupError, backupPath, createBackup, deleteBackup, exclusive, restoreBackup, verifyBackup } from "@/lib/backup";
import { saveSchedule } from "@/lib/backup-schedule";
import { invalidateSettings } from "@/lib/settings";
import { invalidatePublicStats } from "@/lib/stats";
import { invalidateFileAccess } from "@/lib/file-access";

function backupFail(e: unknown): ActionResult<never> {
  if (e instanceof BackupError) return fail(e.message);
  if ((e as { code?: unknown })?.code === "ENOENT") return fail("ไม่พบไฟล์สำรอง อาจถูกลบไปแล้ว");
  return toActionError(e);
}

export async function createBackupAction(fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertUser("backup:manage");
    const includeFiles = fd.get("includeFiles") === "on";
    const b = await exclusive("สำรองข้อมูล", () => createBackup(prisma, { label: "manual", includeFiles }));
    await logAudit({
      action: "สร้างไฟล์สำรอง",
      entityType: "BACKUP",
      entityId: b.name,
      detail: { size: b.size, includeFiles, files: b.manifest?.files ?? 0 },
      actor,
    });
    revalidatePath("/admin/backup");
    return ok(`สร้างไฟล์สำรอง ${b.name} แล้ว`);
  } catch (e) {
    return backupFail(e);
  }
}

/**
 * Replace everything with a stored backup. The archive is checked end to end
 * first, and the current data is saved as a "pre-restore" backup, so a wrong
 * choice can itself be undone from this page.
 */
export async function restoreBackupAction(name: string): Promise<ActionResult> {
  try {
    const actor = await assertUser("backup:manage");
    const file = backupPath(name);
    const { pre, result } = await exclusive("กู้คืนข้อมูล", async () => {
      await verifyBackup(prisma, file);
      const pre = await createBackup(prisma, { label: "pre-restore", includeFiles: false });
      return { pre, result: await restoreBackup(prisma, file) };
    });
    invalidateSettings();
    invalidatePublicStats();
    invalidateFileAccess();
    revalidatePath("/", "layout");
    // The audit log was just replaced too; record the restore in the new one.
    // The admin's own account may not exist in the restored data.
    const stillThere = await prisma.user.count({ where: { id: actor.id } });
    await logAudit({
      action: "กู้คืนข้อมูล",
      entityType: "BACKUP",
      entityId: name,
      detail: { counts: result.counts, photos: result.photos, from: result.manifest.createdAt, preRestore: pre.name },
      actor: { id: stillThere ? actor.id : null, displayName: actor.displayName },
    });
    return ok(`กู้คืนข้อมูลจาก ${name} แล้ว — ข้อมูลก่อนกู้คืนเก็บไว้ที่ ${pre.name} · ทุกบัญชีต้องเข้าสู่ระบบใหม่`);
  } catch (e) {
    return backupFail(e);
  }
}

export async function deleteBackupAction(name: string): Promise<ActionResult> {
  try {
    const actor = await assertUser("backup:manage");
    await deleteBackup(name);
    await logAudit({ action: "ลบไฟล์สำรอง", entityType: "BACKUP", entityId: name, actor });
    revalidatePath("/admin/backup");
    return ok(`ลบไฟล์สำรอง ${name} แล้ว`);
  } catch (e) {
    return backupFail(e);
  }
}

export async function saveScheduleAction(fd: FormData): Promise<ActionResult> {
  try {
    const actor = await assertUser("backup:manage");
    const hour = Number(fd.get("hour"));
    const keepDays = Number(fd.get("keepDays"));
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return fail("เวลาไม่ถูกต้อง", { hour: "เลือกเวลา 00–23 น." });
    if (!Number.isInteger(keepDays) || keepDays < 1 || keepDays > 365)
      return fail("จำนวนวันไม่ถูกต้อง", { keepDays: "ระบุ 1–365 วัน" });
    const s = { enabled: fd.get("enabled") === "on", hour, keepDays, includeFiles: fd.get("includeFiles") === "on" };
    await saveSchedule(prisma, s);
    await logAudit({ action: "ตั้งค่าสำรองอัตโนมัติ", entityType: "BACKUP", detail: s, actor });
    revalidatePath("/admin/backup");
    return ok("บันทึกการตั้งค่าสำรองอัตโนมัติแล้ว");
  } catch (e) {
    return toActionError(e);
  }
}
