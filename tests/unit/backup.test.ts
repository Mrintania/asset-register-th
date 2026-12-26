import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { Prisma } from "@prisma/client";
import { lines, readAll, readTar, TarFormatError, writeTar, type TarSource } from "@/lib/tar";
import { BACKUP_MODELS, BACKUP_NAME_RE, backupPath, coerceRow, EPHEMERAL_MODELS } from "@/lib/backup";
import { can } from "@/lib/rbac";

async function collect(gen: AsyncIterable<Buffer>): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const c of gen) parts.push(c);
  return Buffer.concat(parts);
}

async function* chunked(buf: Buffer, size: number) {
  for (let i = 0; i < buf.length; i += size) yield buf.subarray(i, i + size);
}

const src = (name: string, data: Buffer): TarSource => ({ name, size: data.length, body: () => [data] });

describe("tar writer/reader", () => {
  it("round-trips entries of any size, whatever the chunking", async () => {
    const big = Buffer.alloc(200_000, 7);
    const tar = await collect(writeTar([src("manifest.json", Buffer.from("{}")), src("db/Asset.ndjson", big), src("empty", Buffer.alloc(0))]));
    expect(tar.length % 512).toBe(0);
    for (const size of [1, 13, 512, 100_000]) {
      const got: [string, number][] = [];
      for await (const e of readTar(chunked(tar, size))) got.push([e.name, (await readAll(e.body, 1e6)).length]);
      expect(got).toEqual([
        ["manifest.json", 2],
        ["db/Asset.ndjson", 200_000],
        ["empty", 0],
      ]);
    }
  });

  it("skips bodies the consumer does not read", async () => {
    const tar = await collect(writeTar([src("a", Buffer.alloc(1000, 1)), src("b", Buffer.from("x"))]));
    const names: string[] = [];
    for await (const e of readTar(chunked(tar, 64))) names.push(e.name);
    expect(names).toEqual(["a", "b"]);
  });

  it("produces archives the system tar can list", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tar-"));
    const file = path.join(dir, "t.tar.gz");
    writeFileSync(file, gzipSync(await collect(writeTar([src("manifest.json", Buffer.from("{}")), src("uploads/x.jpg", Buffer.alloc(10))]))));
    expect(execFileSync("tar", ["-tzf", file]).toString().trim().split("\n")).toEqual(["manifest.json", "uploads/x.jpg"]);
  });

  it("refuses traversal names, links and corrupt headers", async () => {
    await expect(collect(writeTar([src("../etc/passwd", Buffer.alloc(1))]))).rejects.toThrow(TarFormatError);
    await expect(collect(writeTar([src("/abs", Buffer.alloc(1))]))).rejects.toThrow(TarFormatError);

    const good = await collect(writeTar([src("ok", Buffer.alloc(1))]));
    const link = Buffer.from(good);
    link[156] = "2".charCodeAt(0); // symlink
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : link[i];
    link.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, "ascii");
    const read = async (b: Buffer) => {
      for await (const e of readTar(chunked(b, 512))) await readAll(e.body, 10);
    };
    await expect(read(link)).rejects.toThrow(/plain files/);

    const corrupt = Buffer.from(good);
    corrupt[0] ^= 1;
    await expect(read(corrupt)).rejects.toThrow(/checksum/);
    await expect(read(good.subarray(0, 600))).rejects.toThrow(/unexpected end/);
  });

  it("splits NDJSON lines across chunk boundaries, including multi-byte Thai", async () => {
    const text = '{"a":"ครุภัณฑ์"}\n{"b":2}\n\n{"c":3}';
    const out: string[] = [];
    for await (const l of lines(chunked(Buffer.from(text), 5))) out.push(l);
    expect(out.map((l) => JSON.parse(l))).toEqual([{ a: "ครุภัณฑ์" }, { b: 2 }, { c: 3 }]);
  });
});

describe("backup format", () => {
  it("accounts for every model: backed up, or deliberately left out as sign-in state", () => {
    const all = Prisma.dmmf.datamodel.models.map((m) => m.name).sort();
    expect([...BACKUP_MODELS, ...EPHEMERAL_MODELS].sort()).toEqual(all);
  });

  it("only accepts generated backup names (no traversal through the download route)", () => {
    expect(BACKUP_NAME_RE.test("edu-logmis-2026-10-11-020000-auto.tar.gz")).toBe(true);
    expect(BACKUP_NAME_RE.test("edu-logmis-2026-10-11-020000-2-pre-restore.tar.gz")).toBe(true);
    for (const bad of ["../edu-logmis-2026-10-11-020000-auto.tar.gz", "edu-logmis-2026-10-11-020000-auto.tar.gz/..", ".env", "x.tar.gz"])
      expect(() => backupPath(bad, "/tmp")).toThrow();
  });

  it("validates rows against the current schema and converts types", () => {
    const raw = {
      id: "a1",
      assetCode: "X-1",
      assetName: "เครื่อง",
      categoryId: "c",
      locationId: "l",
      verificationCode: "V",
      price: "1234.50",
      acquisitionDate: "2026-01-02T00:00:00.000Z",
      status: "ACTIVE",
      dropped: "unknown column is ignored",
    };
    const row = coerceRow("Asset", raw);
    expect(row.price).toBe("1234.50");
    expect(row.acquisitionDate).toBeInstanceOf(Date);
    expect(row).not.toHaveProperty("dropped");
    expect(row).not.toHaveProperty("createdAt"); // missing → schema default
    expect(() => coerceRow("Asset", { ...raw, status: "STOLEN" })).toThrow();
    expect(() => coerceRow("Asset", { ...raw, assetCode: null })).toThrow();
    expect(() => coerceRow("Asset", { ...raw, price: "1e9; DROP" })).toThrow();
    expect(() => coerceRow("Asset", { ...raw, acquisitionDate: "not a date" })).toThrow();
    expect(() => coerceRow("Asset", { id: "a1" })).toThrow(); // required columns missing
    expect(() => coerceRow("Nope", {})).toThrow();
  });

  it("only ADMIN manages backups", () => {
    expect(can("ADMIN", "backup:manage")).toBe(true);
    for (const r of ["STAFF", "AUDITOR", "SECTION"] as const) expect(can(r, "backup:manage")).toBe(false);
  });
});
