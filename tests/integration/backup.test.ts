// Backup → change → restore round trip, and user deletion keeping history.
// Runs against TEST_DATABASE_URL (a throwaway DB), never the dev/prod DB.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, utimesSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";
import {
  BACKUP_MODELS,
  BackupError,
  createBackup,
  listBackups,
  pruneBackups,
  readManifest,
  restoreBackup,
  verifyBackup,
} from "@/lib/backup";
import { readTar, readAll, writeTar, type TarSource } from "@/lib/tar";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const PHOTO = "ASSET_REAL-0001_1760000000000_abcdef.jpg";

async function wipe() {
  for (const t of [
    "userSession",
    "auditLog",
    "assetMaintenance",
    "assetMovement",
    "asset",
    "user",
    "assetLocation",
    "assetCategory",
    "assetSetting",
  ] as const)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma[t] as any).deleteMany({});
}

async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const m of BACKUP_MODELS) {
    const key = m.charAt(0).toLowerCase() + m.slice(1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    out[m] = await (prisma as any)[key].findMany({ orderBy: { [m === "AssetSetting" ? "key" : "id"]: "asc" } });
  }
  return JSON.parse(JSON.stringify(out));
}

async function rewrite(file: string, out: string, edit: (name: string, body: Buffer) => Buffer | null) {
  const entries: TarSource[] = [];
  for await (const e of readTar((async function* () { yield gunzipSync(readFileSync(file)); })())) {
    const body = edit(e.name, await readAll(e.body, 1e8));
    if (body) entries.push({ name: e.name, size: body.length, body: () => [body] });
  }
  const parts: Buffer[] = [];
  for await (const c of writeTar(entries)) parts.push(c);
  writeFileSync(out, gzipSync(Buffer.concat(parts)));
}

describe.skipIf(!url)("backup and restore", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "edu-backups-"));
  const uploads = mkdtempSync(path.join(tmpdir(), "edu-uploads-"));
  let before: Record<string, unknown[]>;
  let file = "";
  let adminId = "";

  beforeAll(async () => {
    await wipe();
    writeFileSync(path.join(uploads, PHOTO), JPEG);
    await prisma.assetSetting.create({ data: { key: "systemName", value: "ระบบทดสอบ" } });
    const cat = await prisma.assetCategory.create({ data: { categoryName: "คอมพิวเตอร์", icon: "🖥️" } });
    const loc = await prisma.assetLocation.create({ data: { locationName: "แผนกทดสอบ" } });
    const admin = await prisma.user.create({
      data: { username: "admin.b", displayName: "ผู้ดูแล", passwordHash: "$argon2id$x", role: "ADMIN", email: "a@x.test" },
    });
    adminId = admin.id;
    await prisma.user.create({
      data: { username: "sec.b", displayName: "แผนก", passwordHash: "!", role: "SECTION", sectionId: loc.id },
    });
    const a = await prisma.asset.create({
      data: {
        assetCode: "REAL-0001",
        assetName: "เครื่องคอมพิวเตอร์",
        categoryId: cat.id,
        locationId: loc.id,
        verificationCode: "BKP-0001",
        price: "24500.75",
        acquisitionDate: new Date("2025-03-04T00:00:00.000Z"),
        imageFileName: PHOTO,
      },
    });
    await prisma.assetMovement.create({
      data: { assetId: a.id, action: "BORROW", toLocationId: loc.id, dateTime: new Date(), by: "ผู้ดูแล", byUserId: admin.id },
    });
    await prisma.assetMaintenance.create({ data: { assetId: a.id, detail: "เปลี่ยนพัดลม", cost: "350.00", by: "ผู้ดูแล" } });
    await prisma.auditLog.create({ data: { action: "เพิ่มครุภัณฑ์", entityType: "ASSET", entityId: a.id, by: "ผู้ดูแล", userId: admin.id } });
    await prisma.userSession.create({ data: { userId: admin.id, expiresAt: new Date(Date.now() + 3_600_000) } });
    before = await snapshot();
  });

  afterAll(async () => prisma.$disconnect());

  it("creates a verified archive with every table and the photos", async () => {
    const b = await createBackup(prisma, { label: "manual", includeFiles: true, dir, uploads });
    file = path.join(dir, b.name);
    expect(b.name).toMatch(/^edu-logmis-\d{4}-\d{2}-\d{2}-\d{6}-manual\.tar\.gz$/);
    const m = await verifyBackup(prisma, file);
    expect(m.counts).toMatchObject({ Asset: 1, User: 2, AssetMovement: 1, AuditLog: 1, AssetSetting: 1 });
    expect(m.files).toBe(1);
    expect((await readManifest(file)).migrations.length).toBeGreaterThan(0);
    expect((await listBackups(dir)).map((x) => x.name)).toEqual([b.name]);
  });

  it("restores the exact data, adds missing photos and clears sign-in state", async () => {
    await prisma.assetMovement.deleteMany({});
    await prisma.asset.updateMany({ data: { assetName: "แก้แล้ว" } });
    await prisma.user.create({ data: { username: "late", displayName: "มาทีหลัง", passwordHash: "!" } });
    const freshUploads = mkdtempSync(path.join(tmpdir(), "edu-uploads2-"));

    const r = await restoreBackup(prisma, file, { uploads: freshUploads });
    expect(r.counts.Asset).toBe(1);
    expect(r.photos).toBe(1);
    expect(readFileSync(path.join(freshUploads, PHOTO))).toEqual(JPEG);
    expect(await snapshot()).toEqual(before);
    expect(await prisma.userSession.count()).toBe(0);
    const asset = await prisma.asset.findFirstOrThrow();
    expect(asset.price.toFixed(2)).toBe("24500.75");
  });

  it("restores a backup made before newer columns existed", async () => {
    const old = path.join(dir, "old.tar.gz");
    await rewrite(file, old, (name, body) =>
      name === "db/Asset.ndjson" ? Buffer.from(body.toString("utf8").replace(/"requisitionNo":null,?/g, "")) : body,
    );
    await verifyBackup(prisma, old);
    await restoreBackup(prisma, old, { uploads });
    expect(await snapshot()).toEqual(before);
  });

  it("rejects a tampered or truncated archive without touching the data", async () => {
    const tampered = path.join(dir, "tampered.tar.gz");
    await rewrite(file, tampered, (name, body) => (name === "db/AssetMovement.ndjson" ? Buffer.alloc(0) : body));
    await expect(verifyBackup(prisma, tampered)).rejects.toThrow(BackupError);

    const missing = path.join(dir, "missing.tar.gz");
    await rewrite(file, missing, (name, body) => (name === "db/AuditLog.ndjson" ? null : body));
    await expect(verifyBackup(prisma, missing)).rejects.toThrow(/ไม่สมบูรณ์/);

    const truncated = path.join(dir, "truncated.tar.gz");
    const raw = readFileSync(file);
    writeFileSync(truncated, raw.subarray(0, Math.floor(raw.length / 2)));
    await expect(verifyBackup(prisma, truncated)).rejects.toThrow(BackupError);

    const notOurs = path.join(dir, "random.tar.gz");
    writeFileSync(notOurs, Buffer.from("hello"));
    await expect(verifyBackup(prisma, notOurs)).rejects.toThrow(BackupError);

    // A failed restore rolls back: the bad row is in the LAST table.
    const badRow = path.join(dir, "bad-row.tar.gz");
    await rewrite(file, badRow, (name, body) =>
      name === "db/AuditLog.ndjson" ? Buffer.from(body.toString().replace('"ASSET"', "null")) : body,
    );
    await expect(restoreBackup(prisma, badRow, { uploads })).rejects.toThrow(BackupError);
    expect(await snapshot()).toEqual(before);
  });

  it("refuses an archive from a newer schema", async () => {
    const newer = path.join(dir, "newer.tar.gz");
    await rewrite(file, newer, (name, body) => {
      if (name !== "manifest.json") return body;
      const m = JSON.parse(body.toString());
      m.migrations.push("29991231000000_future");
      m.appVersion = "v9.9.9";
      return Buffer.from(JSON.stringify(m));
    });
    await expect(verifyBackup(prisma, newer)).rejects.toThrow(/ใหม่กว่า/);
  });

  it("prunes only old automatic/pre-restore backups", async () => {
    const pdir = mkdtempSync(path.join(tmpdir(), "edu-prune-"));
    const names = [
      "edu-logmis-2026-01-01-020000-auto.tar.gz",
      "edu-logmis-2026-01-01-020000-pre-restore.tar.gz",
      "edu-logmis-2026-01-01-020000-manual.tar.gz",
      "edu-logmis-2026-01-01-020000-upload.tar.gz",
      "edu-logmis-2026-10-01-020000-auto.tar.gz",
    ];
    const old = new Date("2026-01-01T00:00:00Z");
    for (const n of names) {
      writeFileSync(path.join(pdir, n), "x");
      if (!n.includes("10-01")) utimesSync(path.join(pdir, n), old, old);
    }
    const removed = await pruneBackups(30, pdir, new Date("2026-10-11T00:00:00Z").getTime());
    expect(removed.sort()).toEqual(names.slice(0, 2).sort());
    expect((await readdir(pdir)).sort()).toEqual(names.slice(2).sort());
  });

  it("deleting a user keeps movement/audit history with the name snapshot", async () => {
    const id = adminId;
    await prisma.userSession.create({ data: { userId: id, expiresAt: new Date(Date.now() + 3_600_000) } });
    await prisma.user.delete({ where: { id } });
    const mv = await prisma.assetMovement.findFirstOrThrow();
    expect(mv.byUserId).toBeNull();
    expect(mv.by).toBe("ผู้ดูแล");
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "เพิ่มครุภัณฑ์" } });
    expect(log.userId).toBeNull();
    expect(await prisma.userSession.count({ where: { userId: id } })).toBe(0);
    expect(existsSync(file)).toBe(true);
  });
});
