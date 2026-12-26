"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { invalidateSettings, SETTING_DEFAULTS, SETTING_KEYS, type SettingKey } from "@/lib/settings";
import { invalidatePublicStats } from "@/lib/stats";
import { invalidateFileAccess } from "@/lib/file-access";
import { clearDemo, createDemo, DemoConflictError, demoExists } from "@/lib/demo";
import { deleteStoredFiles } from "@/lib/storage";
import { fail, ok, toActionError, type ActionResult } from "@/lib/action";

const BOOL_KEYS: SettingKey[] = ["publicShowPrice", "publicShowFunding", "publicShowSerial", "publicShowResponsible"];

export async function saveSettings(fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertUser("settings:write");
    const changed: string[] = [];
    const current = Object.fromEntries((await prisma.assetSetting.findMany()).map((r) => [r.key, r.value]));
    await prisma.$transaction(
      SETTING_KEYS.map((key) => {
        let value = BOOL_KEYS.includes(key) ? String(fd.get(key) === "on") : String(fd.get(key) ?? "").trim();
        if (key === "fiscalYear" && value && !/^\d{4}$/.test(value)) value = "";
        if (key === "contactEmail" && value && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(value)) value = "";
        if (key === "logoUrl" && value && !/^(\/|https:\/\/)[^\s"'<>]*$/.test(value)) value = "";
        value = value.slice(0, 1000);
        if ((current[key] ?? SETTING_DEFAULTS[key]) !== value) changed.push(key);
        return prisma.assetSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      }),
    );
    invalidateSettings();
    invalidatePublicStats();
    await logAudit({ action: "ตั้งค่าระบบ", entityType: "SETTINGS", detail: { changed }, actor: user });
    revalidatePath("/", "layout");
    return ok(changed.length ? "บันทึกการตั้งค่าแล้ว" : "ไม่มีการเปลี่ยนแปลง");
  } catch (e) {
    return toActionError(e);
  }
}

export async function createDemoAction(): Promise<ActionResult> {
  try {
    const user = await assertUser("demo:manage");
    if (await demoExists(prisma)) return fail("มีข้อมูล Demo อยู่แล้ว — ล้างของเดิมก่อนสร้างใหม่");
    const r = await createDemo(prisma);
    invalidatePublicStats();
    await logAudit({ action: "สร้าง Demo", entityType: "DEMO", detail: r, actor: user });
    revalidatePath("/", "layout");
    return ok(
      `สร้างข้อมูลสาธิตแล้ว: ${r.sections} แผนก ครุภัณฑ์ ${r.assets} รายการ และเจ้าหน้าที่แผนก ${r.users} บัญชี (ปิดใช้งานไว้)`,
    );
  } catch (e) {
    if (e instanceof DemoConflictError) return fail(e.message);
    return toActionError(e);
  }
}

export async function clearDemoAction(): Promise<ActionResult> {
  try {
    const user = await assertUser("demo:manage");
    const { counts, files } = await clearDemo(prisma);
    await deleteStoredFiles(...files);
    invalidatePublicStats();
    invalidateFileAccess();
    // Logged as a real (non-demo) row so the clearing itself is never erased.
    await logAudit({ action: "ล้าง Demo", entityType: "DEMO", detail: { ...counts, files: files.length }, actor: user });
    revalidatePath("/", "layout");
    return ok(`ล้างข้อมูล Demo แล้ว (ครุภัณฑ์ ${counts.assets} รายการ) — ข้อมูลจริงไม่ถูกแตะต้อง`);
  } catch (e) {
    if (e instanceof DemoConflictError) return fail(e.message);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003")
      return fail("ล้างไม่ได้: มีครุภัณฑ์จริงอ้างอิงหมวดหมู่/แผนกของ Demo อยู่ กรุณาย้ายครุภัณฑ์นั้นก่อน");
    return toActionError(e);
  }
}
