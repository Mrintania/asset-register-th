"use server";

import { after } from "next/server";
import { parsePattern } from "@/lib/asset-number";
import { hideAssetPhotos, invalidateFileAccess } from "@/lib/file-access";
import { PUBLIC_ASSET } from "@/lib/scope";
import { TERM_MAX } from "@/lib/terms";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { invalidateSettings, SETTING_DEFAULTS, SETTING_KEYS, getTerms, type SettingKey } from "@/lib/settings";
import { invalidatePublicStats } from "@/lib/stats";
import { clearDemo, createDemo, DemoConflictError, demoExists } from "@/lib/demo";
import { deleteStoredFiles, ImageRejectedError, saveLogo } from "@/lib/storage";
import { fail, ok, toActionError, type ActionResult } from "@/lib/action";

// Saved by their own forms below, so this one must not blank them.
const OTHER_FORMS: SettingKey[] = ["logoFile", "assetNumberMode", "assetNumberPattern", "nextSteps"];
const FORM_KEYS = SETTING_KEYS.filter((k) => !OTHER_FORMS.includes(k));
const BOOL_KEYS: SettingKey[] = ["publicPortal", "publicShowPrice", "publicShowFunding", "publicShowSerial", "publicShowResponsible"];

export async function saveSettings(fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertUser("settings:write");
    const changed: string[] = [];
    const current = Object.fromEntries((await prisma.assetSetting.findMany()).map((r) => [r.key, r.value]));
    await prisma.$transaction(
      FORM_KEYS.map((key) => {
        let value = BOOL_KEYS.includes(key) ? String(fd.get(key) === "on") : String(fd.get(key) ?? "").trim();
        if (key === "fiscalYear" && value && !/^\d{4}$/.test(value)) value = "";
        if (key === "contactEmail" && value && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(value)) value = "";
        if ((key === "systemName" || key === "organizationName") && !value) value = SETTING_DEFAULTS[key];
        if (key === "termAssetCode" || key === "termSection") value = value.slice(0, TERM_MAX) || SETTING_DEFAULTS[key];
        value = value.slice(0, 1000);
        if ((current[key] ?? SETTING_DEFAULTS[key]) !== value) changed.push(key);
        return prisma.assetSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      }),
    );
    invalidateSettings();
    invalidatePublicStats();
    invalidateFileAccess();
    // Closed: photos cached under their public URLs must stop resolving. The
    // access check already refuses them, so this can finish after the reply.
    if (changed.includes("publicPortal") && fd.get("publicPortal") !== "on") after(() => hideAssetPhotos(PUBLIC_ASSET));
    await logAudit({ action: "ตั้งค่าระบบ", entityType: "SETTINGS", detail: { changed }, actor: user });
    revalidatePath("/", "layout");
    return ok(changed.length ? "บันทึกการตั้งค่าแล้ว" : "ไม่มีการเปลี่ยนแปลง");
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveNumberPattern(fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertUser("settings:write");
    const mode = fd.get("assetNumberMode") === "auto" ? "auto" : "manual";
    const pattern = parsePattern(String(fd.get("assetNumberPattern") ?? ""));
    if (mode === "auto" && !pattern) return fail("รูปแบบเลขยังไม่ถูกต้อง กรุณาตรวจสอบ");
    const values = { assetNumberMode: mode, ...(pattern ? { assetNumberPattern: JSON.stringify(pattern) } : {}) };
    await prisma.$transaction(
      Object.entries(values).map(([key, value]) => prisma.assetSetting.upsert({ where: { key }, create: { key, value }, update: { value } })),
    );
    invalidateSettings();
    await logAudit({ action: "ตั้งค่าระบบ", entityType: "SETTINGS", detail: { changed: Object.keys(values), ...values }, actor: user });
    revalidatePath("/admin/settings");
    return ok("บันทึกรูปแบบแล้ว มีผลกับรายการที่เพิ่มใหม่");
  } catch (e) {
    return toActionError(e);
  }
}

/** Dashboard: "what to do next" is finished with. */
export async function hideNextSteps(): Promise<ActionResult> {
  try {
    await assertUser("settings:write");
    await prisma.assetSetting.deleteMany({ where: { key: "nextSteps" } });
    invalidateSettings();
    revalidatePath("/admin");
    return ok("ซ่อนรายการแล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

async function setLogo(logoFile: string, detail: string): Promise<void> {
  const user = await assertUser("settings:write");
  const old = await prisma.assetSetting.findUnique({ where: { key: "logoFile" } });
  await prisma.assetSetting.upsert({ where: { key: "logoFile" }, create: { key: "logoFile", value: logoFile }, update: { value: logoFile } });
  invalidateSettings();
  if (old?.value && old.value !== logoFile) await deleteStoredFiles(old.value);
  await logAudit({ action: "ตั้งค่าระบบ", entityType: "SETTINGS", detail: { changed: ["logo"], detail }, actor: user });
  revalidatePath("/", "layout");
}

export async function uploadLogoAction(fd: FormData): Promise<ActionResult> {
  try {
    await assertUser("settings:write"); // before touching the file
    const f = fd.get("logo");
    if (!(f instanceof File)) return fail("กรุณาเลือกไฟล์ตราหน่วย");
    await setLogo(await saveLogo(f), "อัปโหลดตรา");
    return ok("เปลี่ยนตราหน่วยแล้ว");
  } catch (e) {
    if (e instanceof ImageRejectedError) return fail(e.message, { logo: e.message });
    return toActionError(e);
  }
}

export async function removeLogoAction(): Promise<ActionResult> {
  try {
    await setLogo("", "ใช้ไอคอนกลาง");
    return ok("กลับไปใช้ไอคอนกลางแล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

export async function createDemoAction(): Promise<ActionResult> {
  try {
    const t = await getTerms();
    const user = await assertUser("demo:manage");
    if (await demoExists(prisma)) return fail("มีข้อมูล Demo อยู่แล้ว — ล้างของเดิมก่อนสร้างใหม่");
    const r = await createDemo(prisma);
    invalidatePublicStats();
    await logAudit({ action: "สร้าง Demo", entityType: "DEMO", detail: r, actor: user });
    revalidatePath("/", "layout");
    return ok(
      `สร้างข้อมูลสาธิตแล้ว: ${r.sections} ${t.section} ครุภัณฑ์ ${r.assets} รายการ และเจ้าหน้าที่${t.section} ${r.users} บัญชี (ปิดใช้งานไว้)`,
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
      return fail(`ล้างไม่ได้: มีครุภัณฑ์จริงอ้างอิงหมวดหมู่/${(await getTerms()).section}ของ Demo อยู่ กรุณาย้ายครุภัณฑ์นั้นก่อน`);
    return toActionError(e);
  }
}
