// The first-run wizard is reachable by anyone until the first user exists, so
// these check that it needs the install code, saves all or nothing, and can
// only ever finish once.
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { DEFAULT_PATTERN } from "@/lib/asset-number";
import { resetRateLimits } from "@/lib/rate-limit";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);
if (url) (globalThis as unknown as { prisma: PrismaClient }).prisma = prisma;

vi.mock("@/lib/guard", () => ({ ForbiddenError: class extends Error {} }));
vi.mock("@/lib/login", () => ({ startLogin: async () => ({ token: "t", mfaRequired: false }) }));
vi.mock("@/lib/login-finish", () => ({ finishLogin: async () => {} }));
vi.mock("@/lib/request-context", () => ({ requestContext: async () => ({ ip: null, userAgent: null }) }));

const CODE = "ABCD-EFGH-JKLM";
const uploads = mkdtempSync(path.join(tmpdir(), "setup-uploads-"));

const form = (o: Record<string, string | File> = {}) => {
  const f = new FormData();
  const all: Record<string, string | File> = {
    setupCode: "abcd efgh jklm",
    organizationName: "เทศบาลทดสอบ",
    organizationShort: "ทต.",
    address: "",
    phone: "",
    contactEmail: "",
    username: "Somchai",
    displayName: "ผู้ดูแล",
    password: "correct horse battery 42",
    passwordConfirm: "correct horse battery 42",
    termAssetCode: "เลขครุภัณฑ์",
    termSection: "",
    assetNumberMode: "auto",
    assetNumberPattern: JSON.stringify(DEFAULT_PATTERN),
    "category-0": "on",
    "categoryCode-0": "7440",
    "categoryCode-1": "7441",
    ...o,
  };
  for (const [k, v] of Object.entries(all)) f.set(k, v);
  return f;
};
const wipe = async () => {
  await prisma.auditLog.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.user.deleteMany();
  await prisma.assetCategory.deleteMany();
  await prisma.assetSetting.deleteMany();
};
const saved = async () => [await prisma.user.count(), await prisma.assetSetting.count(), await prisma.assetCategory.count()];

describe.skipIf(!url)("first-run setup", () => {
  let actions: typeof import("@/app/setup/actions");
  beforeAll(async () => {
    process.env.UPLOAD_DIR = uploads;
    actions = await import("@/app/setup/actions");
  });
  beforeEach(async () => {
    process.env.SETUP_CODE = CODE;
    resetRateLimits();
    await wipe();
  });
  afterAll(async () => {
    await wipe();
    await prisma.$disconnect();
  });

  // Runs before any test that succeeds: "setup is done" is remembered per process.
  it("refuses a missing or wrong code, and a server without one", async () => {
    for (const setupCode of ["", "ABCD-EFGH-JKLN"]) expect((await actions.finishSetup(form({ setupCode }))).ok).toBe(false);
    for (const weak of ["", "SHORT"]) {
      process.env.SETUP_CODE = weak;
      expect((await actions.finishSetup(form({ setupCode: weak }))).ok).toBe(false);
    }
    expect(await saved()).toEqual([0, 0, 0]);
  });

  it("blocks guessing after 10 wrong codes, even with the right one", async () => {
    for (let i = 0; i < 10; i++) await actions.checkCode(form({ setupCode: `WRONG-${i}` }));
    const r = await actions.finishSetup(form());
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("บ่อยเกินไป") });
    expect(await prisma.user.count()).toBe(0);
  });

  it("checks each step's own answers", async () => {
    expect(await actions.checkStep("org", form({ organizationName: " " }))).toMatchObject({ fieldErrors: { organizationName: expect.any(String) } });
    expect(await actions.checkStep("admin", form({ password: "short" }))).toMatchObject({ fieldErrors: { password: expect.any(String) } });
    expect(await actions.checkStep("admin", form({ passwordConfirm: "x" }))).toMatchObject({ fieldErrors: { passwordConfirm: expect.any(String) } });
    expect(await actions.checkStep("numbers", form({ assetNumberPattern: "{}" }))).toMatchObject({ fieldErrors: { assetNumberPattern: expect.any(String) } });
    for (const s of ["org", "admin", "numbers", "portal", "constructor"]) expect((await actions.checkStep(s, form())).ok).toBe(true);
  });

  it("saves nothing when any part is refused", async () => {
    const png = await sharp({ create: { width: 9, height: 9, channels: 3, background: "#123" } }).png().toBuffer();
    const logo = new File([new Uint8Array(png)], "l.png", { type: "image/png" });
    expect((await actions.finishSetup(form({ logo: new File(["not an image"], "x.png", { type: "image/png" }) }))).ok).toBe(false);
    // Fails inside the transaction, after the emblem and the user were written.
    expect((await actions.finishSetup(form({ logo, "categoryCode-0": "x".repeat(33) }))).ok).toBe(false);
    const { completeSetup, setupSchema } = await import("@/lib/setup");
    const d = setupSchema.parse(Object.fromEntries([...form()].filter(([k]) => !k.startsWith("cat"))));
    await expect(completeSetup(prisma, d, [{ index: 0, code: "x".repeat(99) }], "")).rejects.toThrow();
    expect(await saved()).toEqual([0, 0, 0]);
    expect(readdirSync(uploads)).toEqual([]);
  });

  it("two people finishing at the same moment: exactly one succeeds, then it is closed", async () => {
    // Same emblem from both: the refused one must not delete the other's file.
    const png = await sharp({ create: { width: 9, height: 9, channels: 3, background: "#123" } }).png().toBuffer();
    const logo = new File([new Uint8Array(png)], "l.png", { type: "image/png" });
    const r = await Promise.all([actions.finishSetup(form({ logo })), actions.finishSetup(form({ logo, username: "other", organizationName: "อื่น" }))]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(await prisma.user.findMany({ select: { role: true, isActive: true } })).toEqual([{ role: "ADMIN", isActive: true }]);
    expect(await prisma.assetCategory.findMany({ select: { categoryName: true, code: true } })).toEqual([{ categoryName: "คอมพิวเตอร์", code: "7440" }]);

    const s = Object.fromEntries((await prisma.assetSetting.findMany()).map((x) => [x.key, x.value]));
    expect(s).toMatchObject({ termSection: "แผนก", publicPortal: "false", publicShowSerial: "false", assetNumberMode: "auto", nextSteps: "show" });
    expect(readdirSync(uploads)).toEqual([s.logoFile]);
    expect(s.organizationName).toBe(r[0].ok ? "เทศบาลทดสอบ" : "อื่น");

    expect(await actions.finishSetup(form({ username: "third" }))).toMatchObject({ ok: false, message: expect.stringContaining("เสร็จแล้ว") });
    expect(await prisma.user.count()).toBe(1);
  });
});
