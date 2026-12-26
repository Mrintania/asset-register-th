// Proves SRS §5.6: clearing demo data never touches isDemo=false rows.
// Runs against TEST_DATABASE_URL (a throwaway DB), never the dev/prod DB.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { clearDemo, createDemo, DemoConflictError } from "@/lib/demo";
import { hasUsablePassword } from "@/lib/password";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);

describe.skipIf(!url)("demo data isolation", () => {
  let realAssetId = "";

  beforeAll(async () => {
    for (const t of ["assetMovement", "assetMaintenance", "asset", "assetCategory", "user", "assetLocation", "auditLog"] as const)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (prisma[t] as any).deleteMany({});
    const cat = await prisma.assetCategory.create({ data: { categoryName: "จริง", icon: "🖥️" } });
    const loc = await prisma.assetLocation.create({ data: { locationName: "ห้องจริง" } });
    const a = await prisma.asset.create({
      data: { assetCode: "REAL-0001", assetName: "ของจริง", categoryId: cat.id, locationId: loc.id, verificationCode: "REAL-CODE-01" },
    });
    realAssetId = a.id;
    await prisma.assetMovement.create({
      data: { assetId: a.id, action: "TRANSFER", toLocationId: loc.id, dateTime: new Date(), by: "test" },
    });
    await prisma.auditLog.create({ data: { action: "เพิ่มครุภัณฑ์", entityType: "ASSET", entityId: a.id, by: "test" } });
  });

  afterAll(async () => prisma.$disconnect());

  it("creates ≥12 demo assets with history, all flagged and DEMO- prefixed", async () => {
    await createDemo(prisma);
    const demo = await prisma.asset.findMany({ where: { isDemo: true } });
    expect(demo.length).toBeGreaterThanOrEqual(12);
    expect(demo.every((d) => d.assetCode.startsWith("DEMO-"))).toBe(true);
    expect(await prisma.assetMovement.count({ where: { isDemo: true } })).toBeGreaterThan(0);
    expect(await prisma.assetMaintenance.count({ where: { isDemo: true } })).toBeGreaterThan(0);
  });

  it("creates demo section officers that cannot sign in until an admin acts", async () => {
    const users = await prisma.user.findMany({ where: { isDemo: true } });
    expect(users.length).toBeGreaterThan(0);
    for (const u of users) {
      expect(u.role).toBe("SECTION");
      expect(u.sectionId).not.toBeNull();
      expect(u.isActive).toBe(false);
      expect(hasUsablePassword(u.passwordHash)).toBe(false);
    }
  });

  it("clears every demo row and keeps every real row", async () => {
    const before = {
      assets: await prisma.asset.count({ where: { isDemo: false } }),
      movements: await prisma.assetMovement.count({ where: { isDemo: false } }),
      cats: await prisma.assetCategory.count({ where: { isDemo: false } }),
      locs: await prisma.assetLocation.count({ where: { isDemo: false } }),
      audit: await prisma.auditLog.count({ where: { isDemo: false } }),
    };
    await clearDemo(prisma);
    for (const t of ["asset", "assetMovement", "assetMaintenance", "assetCategory", "assetLocation", "auditLog", "user"] as const)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(await (prisma[t] as any).count({ where: { isDemo: true } })).toBe(0);
    expect(await prisma.asset.count({ where: { isDemo: false } })).toBe(before.assets);
    expect(await prisma.assetMovement.count({ where: { isDemo: false } })).toBe(before.movements);
    expect(await prisma.assetCategory.count({ where: { isDemo: false } })).toBe(before.cats);
    expect(await prisma.assetLocation.count({ where: { isDemo: false } })).toBe(before.locs);
    expect(await prisma.auditLog.count({ where: { isDemo: false } })).toBe(before.audit);
    expect(await prisma.asset.findUnique({ where: { id: realAssetId } })).not.toBeNull();
  });

  it("refuses (rolls back entirely) if a real user is linked to a demo section", async () => {
    await createDemo(prisma);
    const demoLoc = await prisma.assetLocation.findFirstOrThrow({ where: { isDemo: true } });
    const real = await prisma.user.create({
      data: { username: "real.section", displayName: "จริง", role: "SECTION", sectionId: demoLoc.id, passwordHash: "x" },
    });
    await expect(clearDemo(prisma)).rejects.toBeInstanceOf(DemoConflictError);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: real.id } })).toMatchObject({ sectionId: demoLoc.id });
    expect(await prisma.asset.count({ where: { isDemo: true } })).toBeGreaterThan(0);
    await prisma.user.delete({ where: { id: real.id } });
    await clearDemo(prisma);
  });

  it("refuses (rolls back entirely) if a real asset sits in a demo location", async () => {
    await createDemo(prisma);
    const demoLoc = await prisma.assetLocation.findFirstOrThrow({ where: { isDemo: true } });
    await prisma.asset.update({ where: { id: realAssetId }, data: { locationId: demoLoc.id } });
    await expect(clearDemo(prisma)).rejects.toThrow();
    expect(await prisma.asset.count({ where: { isDemo: true } })).toBeGreaterThan(0);
    expect(await prisma.asset.findUnique({ where: { id: realAssetId } })).not.toBeNull();
  });
});
