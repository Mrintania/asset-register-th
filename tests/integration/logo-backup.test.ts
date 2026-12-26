// The emblem travels with the settings: in every archive, photos or not.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { PrismaClient } from "@prisma/client";
import { createBackup, restoreBackup, verifyBackup } from "@/lib/backup";
import { LOGO_NAME_RE, saveLogo } from "@/lib/storage";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);

describe.skipIf(!url)("emblem", () => {
  const root = mkdtempSync(path.join(tmpdir(), "logo-"));
  const uploads = path.join(root, "uploads");
  const before = process.env.UPLOAD_DIR;
  beforeAll(() => {
    process.env.UPLOAD_DIR = uploads;
  });
  afterAll(async () => {
    if (before === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = before;
    await prisma.assetSetting.deleteMany({ where: { key: "logoFile" } });
    rmSync(root, { recursive: true, force: true });
    await prisma.$disconnect();
  });

  it("is re-encoded, named by content, and restored from a data-only backup", async () => {
    const jpg = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#f00" } }).jpeg().toBuffer();
    const name = await saveLogo(new File([new Uint8Array(jpg)], "x.exe"));
    expect(name).toMatch(LOGO_NAME_RE);
    expect((await sharp(readFileSync(path.join(uploads, name))).metadata()).format).toBe("png");
    await prisma.assetSetting.upsert({ where: { key: "logoFile" }, create: { key: "logoFile", value: name }, update: { value: name } });

    const dir = path.join(root, "backups");
    const b = await createBackup(prisma, { label: "manual", includeFiles: false, dir, uploads });
    rmSync(path.join(uploads, name));
    await verifyBackup(prisma, path.join(dir, b.name));
    await restoreBackup(prisma, path.join(dir, b.name), { uploads });
    expect(existsSync(path.join(uploads, name))).toBe(true);
  });

  it("refuses files that are not images", async () => {
    await expect(saveLogo(new File(["<svg xmlns='http://www.w3.org/2000/svg'/>"], "a.svg"))).rejects.toThrow("รองรับเฉพาะ");
  });
});
