// Automatic numbers against real MySQL locks: saving at the same time must
// never issue one number twice, and a deleted item's number is never reused.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { allocateAssetCode, AssetNumberError, deletedNote } from "@/lib/asset-number-server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { newVerificationCode } from "@/lib/verification";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);

describe.skipIf(!url)("automatic asset numbers", () => {
  const cats: string[] = [];
  let loc = "";
  const save = (categoryId: string, fiscalYear: number | null = 2569) =>
    prisma.$transaction(
      async (tx) => {
        const assetCode = await allocateAssetCode(tx, { categoryId, locationId: loc, fiscalYear }, DEFAULT_TERMS);
        return tx.asset.create({ data: { assetCode, assetName: "numbering", categoryId, locationId: loc, fiscalYear, verificationCode: newVerificationCode() } });
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
  const setPattern = (resetBy: string[]) => {
    const value = JSON.stringify({ parts: [{ type: "text", text: "กษ" }, { type: "category" }, { type: "year2" }, { type: "seq" }], separator: "-", digits: 4, resetBy });
    return prisma.assetSetting.upsert({ where: { key: "assetNumberPattern" }, create: { key: "assetNumberPattern", value }, update: { value } });
  };

  beforeAll(async () => {
    for (const code of ["N1", "N2", null]) cats.push((await prisma.assetCategory.create({ data: { categoryName: `num ${code}`, code } })).id);
    loc = (await prisma.assetLocation.create({ data: { locationName: "num" } })).id;
  });
  beforeEach(() => prisma.asset.deleteMany({ where: { locationId: loc } }));
  afterAll(async () => {
    await prisma.asset.deleteMany({ where: { locationId: loc } });
    await prisma.assetCategory.deleteMany({ where: { id: { in: cats } } });
    await prisma.assetLocation.deleteMany({ where: { id: loc } });
    await prisma.assetSetting.deleteMany({ where: { key: "assetNumberPattern" } });
    await prisma.$disconnect();
  });

  it("30 people saving at once get 30 consecutive numbers", async () => {
    await setPattern(["year", "category"]);
    const rows = await Promise.all(Array.from({ length: 30 }, () => save(cats[0])));
    expect(rows.map((r) => r.assetCode).sort()).toEqual(Array.from({ length: 30 }, (_, i) => `กษ-N1-69-${String(i + 1).padStart(4, "0")}`));
  });

  it("one running number shared by all categories is not repeated either", async () => {
    await setPattern([]);
    const rows = await Promise.all(Array.from({ length: 20 }, (_, i) => save(cats[i % 2], 2568 + (i % 3))));
    expect(new Set(rows.map((r) => r.assetCode.slice(-4))).size).toBe(20);
  });

  it("continues after imported numbers and skips deleted ones", async () => {
    await setPattern(["year", "category"]);
    await prisma.asset.create({ data: { assetCode: "กษ-N1-69-0120", assetName: "old", categoryId: cats[0], locationId: loc, verificationCode: newVerificationCode() } });
    const a = await save(cats[0]);
    expect(a.assetCode).toBe("กษ-N1-69-0121");
    await prisma.asset.update({ where: { id: a.id }, data: { deletedAt: new Date(), assetCode: `DEL-${a.id.slice(-6)}`, note: deletedNote(a.assetCode, "เดิม") } });
    expect((await save(cats[0])).assetCode).toBe("กษ-N1-69-0122");
  });

  it("never issues a number with a part missing", async () => {
    await expect(save(cats[2])).rejects.toMatchObject({ field: "categoryId" });
    await expect(save(cats[0], null)).rejects.toMatchObject({ field: "fiscalYear" });
    await prisma.assetSetting.deleteMany({ where: { key: "assetNumberPattern" } });
    await expect(save(cats[0])).rejects.toBeInstanceOf(AssetNumberError);
  });
});
