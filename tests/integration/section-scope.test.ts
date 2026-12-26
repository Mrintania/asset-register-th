// A section officer (Role SECTION) must never reach another section's assets
// through the movement rules, and never move an asset out of their section.
// Runs against TEST_DATABASE_URL only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { applyMovement, MovementRuleError } from "@/lib/movements";
import { assetScope } from "@/lib/scope";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);

describe.skipIf(!url)("section scope", () => {
  const ids = { cat: "", mine: "", other: "", myAsset: "", otherAsset: "" };
  const officer = () => ({ role: "SECTION" as const, sectionId: ids.mine });
  const base = { toLocationId: null, borrowerName: null, dueDate: null, note: null, by: "test", byUserId: null };

  beforeAll(async () => {
    ids.cat = (await prisma.assetCategory.create({ data: { categoryName: "scope-test" } })).id;
    ids.mine = (await prisma.assetLocation.create({ data: { locationName: "scope-mine" } })).id;
    ids.other = (await prisma.assetLocation.create({ data: { locationName: "scope-other" } })).id;
    const mk = (code: string, locationId: string) =>
      prisma.asset.create({ data: { assetCode: code, assetName: code, categoryId: ids.cat, locationId, verificationCode: code } });
    ids.myAsset = (await mk("SCOPE-MINE-1", ids.mine)).id;
    ids.otherAsset = (await mk("SCOPE-OTHR-1", ids.other)).id;
  });

  afterAll(async () => {
    await prisma.asset.deleteMany({ where: { id: { in: [ids.myAsset, ids.otherAsset] } } });
    await prisma.assetLocation.deleteMany({ where: { id: { in: [ids.mine, ids.other] } } });
    await prisma.assetCategory.deleteMany({ where: { id: ids.cat } });
    await prisma.$disconnect();
  });

  it("lists only the officer's own section", async () => {
    const rows = await prisma.asset.findMany({ where: { id: { in: [ids.myAsset, ids.otherAsset] }, ...assetScope(officer()) } });
    expect(rows.map((r) => r.id)).toEqual([ids.myAsset]);
    const none = await prisma.asset.count({ where: assetScope({ role: "SECTION", sectionId: null }) });
    expect(none).toBe(0);
  });

  it("can't touch another section's asset", async () => {
    await expect(
      prisma.$transaction((tx) =>
        applyMovement(tx, { ...base, assetId: ids.otherAsset, action: "BORROW", borrowerName: "x", dateTime: new Date(), user: officer() }),
      ),
    ).rejects.toBeInstanceOf(MovementRuleError);
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: ids.otherAsset } })).status).toBe("ACTIVE");
  });

  it("can't transfer out, and a return stays in the section", async () => {
    await expect(
      prisma.$transaction((tx) =>
        applyMovement(tx, { ...base, assetId: ids.myAsset, action: "TRANSFER", toLocationId: ids.other, dateTime: new Date(), user: officer() }),
      ),
    ).rejects.toBeInstanceOf(MovementRuleError);

    await prisma.$transaction((tx) =>
      applyMovement(tx, { ...base, assetId: ids.myAsset, action: "BORROW", borrowerName: "x", dateTime: new Date(), user: officer() }),
    );
    await prisma.$transaction((tx) =>
      applyMovement(tx, { ...base, assetId: ids.myAsset, action: "RETURN", toLocationId: ids.other, dateTime: new Date(), user: officer() }),
    );
    const a = await prisma.asset.findUniqueOrThrow({ where: { id: ids.myAsset } });
    expect(a).toMatchObject({ status: "ACTIVE", locationId: ids.mine });
  });
});
