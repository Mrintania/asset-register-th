// Asset import against real MySQL: large files, numbering, scope, all-or-nothing.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { checkAssetImport, importAssets } from "@/lib/asset-import";
import { allocateAssetCode } from "@/lib/asset-number-server";
import { toCsv } from "@/lib/csv";
import { SETTING_DEFAULTS, type Settings } from "@/lib/settings";
import { DEFAULT_TERMS } from "@/lib/terms";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);
const pattern = JSON.stringify({ parts: [{ type: "category" }, { type: "year2" }, { type: "seq" }], separator: "-", digits: 4, resetBy: ["year", "category"] });
const auto = { ...SETTING_DEFAULTS, assetNumberMode: "auto", assetNumberPattern: pattern } as Settings;
const manual = { ...SETTING_DEFAULTS } as Settings;
const staff = { role: "STAFF" as const, sectionId: null };
const HEAD = ["เลขที่ใบเบิก", "ชื่อครุภัณฑ์", "หมวดหมู่", "แผนก", "ปีงบประมาณ", "ราคา"];

describe.skipIf(!url)("asset import", () => {
  let cat = "";
  const loc: string[] = [];
  const clear = () => prisma.asset.deleteMany({ where: { locationId: { in: loc } } });
  const codes = async () => (await prisma.asset.findMany({ where: { locationId: { in: loc } }, select: { assetCode: true }, orderBy: { assetCode: "asc" } })).map((a) => a.assetCode);

  beforeAll(async () => {
    cat = (await prisma.assetCategory.create({ data: { categoryName: "imp-cat", code: "IMP" } })).id;
    for (const n of ["imp-1", "imp-2"]) loc.push((await prisma.assetLocation.create({ data: { locationName: n } })).id);
    await prisma.assetSetting.upsert({ where: { key: "assetNumberPattern" }, create: { key: "assetNumberPattern", value: pattern }, update: { value: pattern } });
  });
  beforeEach(clear);
  afterAll(async () => {
    await clear();
    await prisma.assetCategory.deleteMany({ where: { id: cat } });
    await prisma.assetLocation.deleteMany({ where: { id: { in: loc } } });
    await prisma.assetSetting.deleteMany({ where: { key: "assetNumberPattern" } });
    await prisma.$disconnect();
  });

  it("5,000 rows, numbered automatically around typed numbers; the next asset continues", async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => [i === 10 ? "IMP-69-0100" : i === 11 ? "OLD/1" : "", `รายการ ${i}`, "imp-cat", "imp-1", "2569", "1,000"]);
    const r = await checkAssetImport(prisma, toCsv(HEAD, rows), staff, auto);
    expect(r.issues).toEqual([]);
    await importAssets(prisma, r.rows, DEFAULT_TERMS);
    const all = await codes();
    expect(all.length).toBe(5000);
    expect(all).toContain("IMP-69-0101");
    expect(all).toContain("IMP-69-5098");
    const next = await prisma.$transaction((tx) => allocateAssetCode(tx, { categoryId: cat, locationId: loc[0], fiscalYear: 2569 }, DEFAULT_TERMS));
    expect(next).toBe("IMP-69-5099");
  }, 60_000);

  it("goes past the last digit without repeating", async () => {
    const row = (code: string) => [code, "ก", "imp-cat", "imp-1", "2569", ""];
    const r = await checkAssetImport(prisma, toCsv(HEAD, [row("IMP-69-9998"), row("IMP-69-10000"), row(""), row(""), row("")]), staff, auto);
    await importAssets(prisma, r.rows, DEFAULT_TERMS);
    expect(await codes()).toEqual(["IMP-69-10000", "IMP-69-10001", "IMP-69-10002", "IMP-69-9998", "IMP-69-9999"]);
  });

  it("refuses numbers already in the register, and adds nothing when one row collides", async () => {
    const file = toCsv(HEAD, [["Imp-A", "ก", "IMP", "imp-1", "", ""], ["IMP-B", "ข", "IMP", "imp-1", "", ""]]);
    const first = await checkAssetImport(prisma, file, staff, manual);
    // Someone adds the same number between the check and the import.
    await importAssets(prisma, [first.rows[1]], DEFAULT_TERMS);
    await expect(importAssets(prisma, first.rows, DEFAULT_TERMS)).rejects.toMatchObject({ code: "P2002" });
    expect(await codes()).toEqual(["IMP-B"]);
    const again = await checkAssetImport(prisma, file.replace("IMP-B", "imp-b"), staff, manual);
    expect(again.issues.map((i) => i.line)).toEqual([3]);
  });

  it("a section officer can only import into their own section", async () => {
    const file = toCsv(HEAD, [["S1", "ก", "IMP", "imp-1", "", ""], ["S2", "ข", "IMP", "imp-2", "", ""]]);
    const r = await checkAssetImport(prisma, file, { role: "SECTION", sectionId: loc[0] }, manual);
    expect(r.rows.map((x) => x.line)).toEqual([2]);
    expect(r.unknownSections).toEqual(["imp-2"]);
    expect((await checkAssetImport(prisma, file, { role: "SECTION", sectionId: null }, manual)).rows).toEqual([]);
  });
});
