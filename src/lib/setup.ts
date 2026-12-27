import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import { access, mkdir, statfs } from "node:fs/promises";
import { z } from "zod";
import type { Prisma, PrismaClient } from "@prisma/client";
import { optStr, reqStr } from "@/lib/fields";
import { parsePattern } from "@/lib/asset-number";
import { backupDir } from "@/lib/backup";
import { hashPassword, passwordSchema } from "@/lib/password";
import { type SettingKey, type Settings } from "@/lib/settings";
import { STARTER_CATEGORIES } from "@/lib/starter-categories";
import { uploadDir } from "@/lib/storage";
import { DEFAULT_TERMS, TERM_MAX } from "@/lib/terms";
import { optEmail, usernameSchema } from "@/lib/user-input";

// The first-run wizard (/setup). It is open to anyone who can reach the site
// before the first user exists, so every step needs the install code that
// install.sh printed on the server.

const plain = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
const CODE_MIN = 12;

/** False when the server has no usable SETUP_CODE: then nobody can run the wizard. */
export const setupCodeConfigured = () => plain(process.env.SETUP_CODE ?? "").length >= CODE_MIN;

/** Case, spaces and dashes don't matter: people copy it by hand from another screen. */
export function setupCodeMatches(given: string): boolean {
  if (!setupCodeConfigured()) return false;
  const h = (v: string) => createHash("sha256").update(plain(v)).digest();
  return timingSafeEqual(h(given), h(process.env.SETUP_CODE!));
}

// ─── Readiness ───────────────────────────────────────────────────────────────

export interface Check {
  label: string;
  state: "ok" | "warn" | "fail";
  /** What to do about it. */
  hint?: string;
}

const LOW_DISK = 5 * 1024 ** 3;

async function dirCheck(label: string, dir: () => string): Promise<Check> {
  try {
    await mkdir(dir(), { recursive: true });
    await access(dir(), constants.W_OK);
    return { label, state: "ok" };
  } catch {
    return { label, state: "fail", hint: "แอปเขียนไฟล์ในโฟลเดอร์นี้ไม่ได้ ให้ผู้ดูแลเครื่องตรวจสิทธิ์ของโฟลเดอร์" };
  }
}

export async function readiness(db: PrismaClient): Promise<Check[]> {
  const database = db.assetSetting.count().then(
    (): Check => ({ label: "ฐานข้อมูล", state: "ok" }),
    (): Check => ({ label: "ฐานข้อมูล", state: "fail", hint: "เชื่อมต่อไม่ได้หรือยังสร้างตารางไม่ครบ ให้ผู้ดูแลเครื่องดูบันทึกการทำงาน" }),
  );
  const checks = await Promise.all([database, dirCheck("โฟลเดอร์รูปภาพ", uploadDir), dirCheck("โฟลเดอร์ไฟล์สำรอง", backupDir)]);
  const disk = await statfs(process.env.UPLOAD_DIR || ".").then(
    (f) => f.bavail * f.bsize,
    () => null,
  );
  if (disk !== null) {
    const label = `พื้นที่ดิสก์ว่าง ${(disk / 1024 ** 3).toLocaleString("th-TH", { maximumFractionDigits: 1 })} GB`;
    checks.push(disk < LOW_DISK ? { label, state: "warn", hint: "ควรมีอย่างน้อย 5 GB สำหรับรูปภาพและไฟล์สำรอง" } : { label, state: "ok" });
  }
  if ((process.env.AUTH_SECRET ?? "").length < 32)
    checks.push({ label: "กุญแจลับของระบบ (AUTH_SECRET)", state: "fail", hint: "ยังไม่ได้ตั้งค่า หรือสั้นกว่า 32 ตัวอักษร" });
  return checks;
}

// ─── Input ───────────────────────────────────────────────────────────────────

const text = (max?: number) => optStr(max).transform((v) => v ?? "");
const term = (fallback: string) =>
  z.string().trim().max(TERM_MAX, `ยาวเกิน ${TERM_MAX} ตัวอักษร`).default("").transform((v) => v || fallback);
const checkbox = z
  .literal("on")
  .optional()
  .transform((v) => v === "on");

const fields = z.object({
  organizationName: reqStr("ชื่อหน่วยงาน"),
  organizationShort: text(40),
  address: text(500),
  phone: text(64),
  contactEmail: optEmail,
  username: usernameSchema,
  displayName: reqStr("ชื่อที่แสดง"),
  password: z.string().default(""),
  passwordConfirm: z.string().default(""),
  termAssetCode: term(DEFAULT_TERMS.assetCode),
  termSection: term(DEFAULT_TERMS.section),
  assetNumberMode: z.enum(["auto", "manual"]),
  assetNumberPattern: z.string().max(2000),
  publicPortal: checkbox,
  publicShowPrice: checkbox,
  publicShowFunding: checkbox,
  publicShowSerial: checkbox,
  publicShowResponsible: checkbox,
});

type Rule<K extends keyof z.infer<typeof fields>> = (d: Pick<z.infer<typeof fields>, K>, ctx: z.RefinementCtx) => void;

const passwordRule: Rule<"username" | "displayName" | "password" | "passwordConfirm"> = (d, ctx) => {
  const pw = passwordSchema([d.username, d.displayName]).safeParse(d.password);
  if (!pw.success) ctx.addIssue({ code: "custom", path: ["password"], message: pw.error.issues[0].message });
  else if (d.password !== d.passwordConfirm)
    ctx.addIssue({ code: "custom", path: ["passwordConfirm"], message: "รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน" });
};
const numberRule: Rule<"assetNumberMode" | "assetNumberPattern"> = (d, ctx) => {
  if (d.assetNumberMode === "auto" && !parsePattern(d.assetNumberPattern))
    ctx.addIssue({ code: "custom", path: ["assetNumberPattern"], message: "รูปแบบเลขยังไม่ถูกต้อง กรุณาตรวจสอบ" });
};

/** The whole form, checked when finishing. */
export const setupSchema = fields.superRefine(passwordRule).superRefine(numberRule);
export type SetupInput = z.infer<typeof setupSchema>;

/** One step's fields, checked on "ถัดไป". Steps without rules aren't listed. */
export const STEP_SCHEMAS: Record<string, z.ZodType> = {
  org: fields.pick({ organizationName: true, organizationShort: true, address: true, phone: true, contactEmail: true }),
  admin: fields.pick({ username: true, displayName: true, password: true, passwordConfirm: true }).superRefine(passwordRule),
  numbers: fields.pick({ termAssetCode: true, termSection: true, assetNumberMode: true, assetNumberPattern: true }).superRefine(numberRule),
};

export interface PickedCategory {
  index: number;
  code: string | null;
}

/** Starter categories ticked in the form, with the codes typed beside them. */
export function pickedCategories(fd: FormData): PickedCategory[] {
  return STARTER_CATEGORIES.flatMap((_, index) => {
    if (fd.get(`category-${index}`) !== "on") return [];
    const code = String(fd.get(`categoryCode-${index}`) ?? "").trim();
    if (code.length > 32)
      throw new z.ZodError([{ code: "custom", path: [`categoryCode-${index}`], message: "ยาวเกิน 32 ตัวอักษร", input: "" }]);
    return [{ index, code: code || null }];
  });
}

// ─── Finish ──────────────────────────────────────────────────────────────────

export class AlreadySetUpError extends Error {}

/**
 * Save everything and create the first admin, all or nothing. The marker row
 * stays locked until commit, so of two people finishing at the same moment the
 * second waits, then sees the first one's user and is refused.
 */
export async function completeSetup(db: PrismaClient, d: SetupInput, categories: PickedCategory[], logoFile: string) {
  const passwordHash = await hashPassword(d.password);
  const values = {
    organizationName: d.organizationName,
    organizationShort: d.organizationShort,
    address: d.address,
    phone: d.phone,
    contactEmail: d.contactEmail ?? "",
    logoFile,
    termAssetCode: d.termAssetCode,
    termSection: d.termSection,
    assetNumberMode: d.assetNumberMode,
    assetNumberPattern: parsePattern(d.assetNumberPattern) ? d.assetNumberPattern : "",
    publicPortal: String(d.publicPortal),
    publicShowPrice: String(d.publicShowPrice),
    publicShowFunding: String(d.publicShowFunding),
    publicShowSerial: String(d.publicShowSerial),
    publicShowResponsible: String(d.publicShowResponsible),
    nextSteps: "show",
  } satisfies Partial<Settings>;

  return db.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const now = new Date().toISOString();
      await tx.$executeRaw`INSERT INTO asset_settings (\`key\`, value) VALUES ('setupCompletedAt', ${now}) ON DUPLICATE KEY UPDATE value = ${now}`;
      if (await tx.user.count()) throw new AlreadySetUpError();
      const user = await tx.user.create({
        data: { username: d.username, displayName: d.displayName, role: "ADMIN", passwordHash },
      });
      for (const [key, value] of Object.entries(values) as [SettingKey, string][])
        await tx.assetSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      await tx.assetCategory.createMany({
        data: categories.map(({ index, code }) => {
          const { name: categoryName, icon, color } = STARTER_CATEGORIES[index];
          return { categoryName, icon, color, code };
        }),
      });
      return user;
    },
    { maxWait: 15_000, timeout: 20_000 },
  );
}
