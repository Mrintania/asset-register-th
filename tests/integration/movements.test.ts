// Two staff lending the same item at the same moment must not both succeed
// (OWASP A06 — race in a business rule). Runs against TEST_DATABASE_URL only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { applyMovement, MovementRuleError } from "@/lib/movements";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);

describe.skipIf(!url)("movement concurrency", () => {
  let assetId = "";
  let categoryId = "";
  let locationId = "";

  beforeAll(async () => {
    const cat = await prisma.assetCategory.create({ data: { categoryName: "race-test" } });
    const loc = await prisma.assetLocation.create({ data: { locationName: "race-test" } });
    categoryId = cat.id;
    locationId = loc.id;
    const a = await prisma.asset.create({
      data: { assetCode: "RACE-0001", assetName: "race", categoryId, locationId, verificationCode: "RACE-CODE-1" },
    });
    assetId = a.id;
  });

  afterAll(async () => {
    await prisma.asset.deleteMany({ where: { id: assetId } }); // cascades movements
    await prisma.assetCategory.deleteMany({ where: { id: categoryId } });
    await prisma.assetLocation.deleteMany({ where: { id: locationId } });
    await prisma.$disconnect();
  });

  it("lets exactly one of two simultaneous BORROWs through", async () => {
    const borrow = (who: string) =>
      prisma.$transaction((tx) =>
        applyMovement(tx, {
          assetId,
          action: "BORROW",
          toLocationId: null,
          borrowerName: who,
          dueDate: null,
          dateTime: new Date(),
          note: null,
          by: "test",
          byUserId: null,
        }),
      );
    const results = await Promise.allSettled([borrow("A"), borrow("B")]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect(failed[0].reason).toBeInstanceOf(MovementRuleError);
    expect(await prisma.assetMovement.count({ where: { assetId, action: "BORROW" } })).toBe(1);
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: assetId } })).status).toBe("BORROWED");
  });
});
