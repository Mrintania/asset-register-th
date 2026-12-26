// Closing the public portal must hide everything from signed-out visitors at
// the data layer, whatever page or URL asks.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { newVerificationCode } from "@/lib/verification";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);
if (url) (globalThis as unknown as { prisma: PrismaClient }).prisma = prisma;

const PHOTO = "ASSET_P-1_1700000000000_abcdef.jpg";

describe.skipIf(!url)("closed public portal", () => {
  let ids = { category: "", location: "" };
  const setPortal = async (value: string) => {
    await prisma.assetSetting.upsert({ where: { key: "publicPortal" }, create: { key: "publicPortal", value }, update: { value } });
    (await import("@/lib/settings")).invalidateSettings();
    (await import("@/lib/file-access")).invalidateFileAccess();
    (await import("@/lib/stats")).invalidatePublicStats();
  };
  const visible = async () => {
    const [{ getSettings }, { viewerAssetScope }, { assetWhere, parseFilters }, { fileAccess }, { assetStats }] = await Promise.all([
      import("@/lib/settings"),
      import("@/lib/scope"),
      import("@/lib/asset-query"),
      import("@/lib/file-access"),
      import("@/lib/stats"),
    ]);
    const s = await getSettings();
    return {
      detail: await prisma.asset.count({ where: { AND: [{ locationId: ids.location }, viewerAssetScope(null, s)] } }),
      list: await prisma.asset.count({ where: { AND: [{ locationId: ids.location }, assetWhere(parseFilters({}), { publicView: s })] } }),
      photo: await fileAccess(PHOTO),
      stats: (await assetStats({ withValue: false, publicOnly: true })).total,
    };
  };

  beforeAll(async () => {
    const category = await prisma.assetCategory.create({ data: { categoryName: "portal" } });
    const location = await prisma.assetLocation.create({ data: { locationName: "portal" } });
    ids = { category: category.id, location: location.id };
    await prisma.asset.create({
      data: { assetCode: "P-1", assetName: "portal", categoryId: category.id, locationId: location.id, verificationCode: newVerificationCode(), imageFileName: PHOTO },
    });
  });
  afterAll(async () => {
    await prisma.asset.deleteMany({ where: { locationId: ids.location } });
    await prisma.assetCategory.delete({ where: { id: ids.category } });
    await prisma.assetLocation.delete({ where: { id: ids.location } });
    await setPortal("true");
    await prisma.assetSetting.deleteMany({ where: { key: "publicPortal" } });
    await prisma.$disconnect();
  });

  it("shows public assets while open", async () => {
    await setPortal("true");
    const v = await visible();
    expect(v).toMatchObject({ detail: 1, list: 1, photo: "public" });
    expect(v.stats).toBeGreaterThan(0);
  });

  it("shows nothing while closed", async () => {
    await setPortal("false");
    expect(await visible()).toEqual({ detail: 0, list: 0, photo: "staff", stats: 0 });
  });
});
