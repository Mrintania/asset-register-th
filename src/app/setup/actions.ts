"use server";

import { after } from "next/server";
import { prisma } from "@/lib/db";
import { fail, formToObject, ok, toActionError, type ActionResult } from "@/lib/action";
import { logAudit } from "@/lib/audit";
import { finishLogin } from "@/lib/login-finish";
import { startLogin } from "@/lib/login";
import { rateLimit, rateLimited } from "@/lib/rate-limit";
import { requestContext } from "@/lib/request-context";
import { getSettings, invalidateSettings } from "@/lib/settings";
import {
  AlreadySetUpError,
  completeSetup,
  pickedCategories,
  readiness,
  setupCodeConfigured,
  setupCodeMatches,
  setupSchema,
  STEP_SCHEMAS,
  type Check,
} from "@/lib/setup";
import { setupNeeded } from "@/lib/setup-state";
import { deleteStoredFiles, ImageRejectedError, saveLogo } from "@/lib/storage";
import { addressManaged, AddressError, addressOrigin, parseAddress, readAddress, saveAddress } from "@/lib/web-address";

const CLOSED = "ระบบนี้ตั้งค่าเสร็จแล้ว กรุณาเข้าสู่ระบบ";

/** Every call: setup still open, and the right install code. Null = allowed. */
async function gate(fd: FormData): Promise<ActionResult<never> | null> {
  if (!(await setupNeeded())) return fail(CLOSED);
  if (!setupCodeConfigured()) return fail("เซิร์ฟเวอร์ยังไม่ได้ตั้งรหัสติดตั้ง (SETUP_CODE)");
  // Only wrong codes count (the wizard sends the code with every step), but
  // once blocked even the right one is refused until the window passes.
  const { ip } = await requestContext();
  const limit = [`setup:${ip ?? "all"}`, 10, 15 * 60_000] as const;
  if (!rateLimited(...limit)) {
    if (setupCodeMatches(String(fd.get("setupCode") ?? "").slice(0, 100))) return null;
    rateLimit(...limit);
    if (!rateLimited(...limit)) return fail("รหัสติดตั้งไม่ถูกต้อง", { setupCode: "รหัสติดตั้งไม่ถูกต้อง" });
  }
  const { firstBlock, retryAfterSec } = rateLimit(...limit);
  if (firstBlock) await logAudit({ action: "จำกัดการลองรหัสติดตั้ง", entityType: "SECURITY", actor: null });
  const message = `ลองบ่อยเกินไป กรุณารอ ${Math.ceil(retryAfterSec / 60)} นาที`;
  return fail(message, { setupCode: message });
}

export async function checkCode(fd: FormData): Promise<ActionResult<Check[]>> {
  try {
    return (await gate(fd)) ?? ok("", await readiness(prisma));
  } catch (e) {
    return toActionError(e);
  }
}

/** "ถัดไป": check one step's answers. Nothing is saved until the last step. */
export async function checkStep(step: string, fd: FormData): Promise<ActionResult> {
  try {
    const refused = await gate(fd);
    if (refused) return refused;
    if (Object.hasOwn(STEP_SCHEMAS, step)) STEP_SCHEMAS[step].parse(formToObject(fd));
    if (step === "numbers") pickedCategories(fd);
    return ok("");
  } catch (e) {
    return toActionError(e);
  }
}

/**
 * Saved at once, unlike the other steps: the password must be typed at the new
 * address. The app reads its address only when starting, so it exits and Docker
 * starts it again; the browser continues the wizard at `next`.
 */
export async function saveAddressStep(fd: FormData): Promise<ActionResult<{ next: string } | undefined>> {
  try {
    const refused = await gate(fd);
    if (refused) return refused;
    const a = parseAddress(fd.get("addressMode"), fd.get("addressHost"));
    const current = await readAddress();
    if (current?.mode === a.mode && current.host === a.host) return ok("");
    await saveAddress(a);
    after(() => setTimeout(() => process.exit(0), 1000));
    return ok("", { next: `${addressOrigin(a)}/setup` });
  } catch (e) {
    if (e instanceof AddressError) return fail(e.message, { addressHost: e.message });
    return toActionError(e);
  }
}

export async function finishSetup(fd: FormData): Promise<ActionResult<{ next: string }>> {
  let logoFile = "";
  try {
    const refused = await gate(fd);
    if (refused) return refused;
    if (addressManaged() && !(await readAddress())) return fail("กรุณาตั้งที่อยู่เว็บก่อน");
    const d = setupSchema.parse(formToObject(fd));
    const categories = pickedCategories(fd);
    const logo = fd.get("logo");
    if (logo instanceof File && logo.size > 0) logoFile = await saveLogo(logo);

    const user = await completeSetup(prisma, d, categories, logoFile);
    invalidateSettings();
    await logAudit({ action: "ติดตั้งระบบ", entityType: "SETTINGS", detail: { organizationName: d.organizationName }, actor: user });
    // Setup is complete either way; if signing in fails they use the login page.
    try {
      await finishLogin((await startLogin(user, "password", false)).token);
      return ok("ตั้งค่าเสร็จแล้ว ยินดีต้อนรับ", { next: "/admin" });
    } catch (e) {
      console.error("[setup] automatic sign-in failed", e);
      return ok("ตั้งค่าเสร็จแล้ว กรุณาเข้าสู่ระบบ", { next: "/login" });
    }
  } catch (e) {
    // The emblem was stored before the transaction. Emblems are named by
    // content, so keep it if the setup that did succeed uses the same one.
    if (logoFile) {
      invalidateSettings();
      const used = await getSettings().then((s) => s.logoFile, () => logoFile);
      if (used !== logoFile) await deleteStoredFiles(logoFile).catch(() => {});
    }
    if (e instanceof AlreadySetUpError) return fail(CLOSED);
    if (e instanceof ImageRejectedError) return fail(e.message, { logo: e.message });
    return toActionError(e);
  }
}
