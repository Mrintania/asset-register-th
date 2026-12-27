import "server-only";
import { once } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { createGunzip, createGzip } from "node:zlib";
import { Prisma, type PrismaClient } from "@prisma/client";
import { LOGO_NAME_RE, sniffImage, storedKind, STORED_NAME_RE, uploadDir } from "@/lib/storage";
import { lines, readAll, readTar, TarFormatError, writeTar, type TarEntry, type TarSource } from "@/lib/tar";
import { APP_VERSION } from "@/lib/version";

// ─── Application backups ─────────────────────────────────────────────────────
// One .tar.gz holds everything needed to rebuild the register on this or a new
// server:
//
//   manifest.json            what/when/which schema (migrations) — always first
//   uploads/<photo>.jpg      asset photos (optional)
//   db/<Model>.ndjson        one JSON row per line, in foreign-key order
//
// Archives live in backupDir() (outside the release directory, 0700). Restore
// is all-or-nothing for the database: every table is emptied and refilled in
// ONE transaction, so a bad file leaves the current data untouched. Photos are
// only ever added (stored names are unique), never deleted.
//
// Sign-in state (sessions, login challenges, one-time codes, password links)
// is never exported; a restore clears it, so everyone signs in again.

export const BACKUP_MODELS = [
  "AssetSetting",
  "AssetCategory",
  "AssetLocation",
  "User",
  "Asset",
  "AssetMovement",
  "AssetMaintenance",
  "AuditLog",
] as const;
export const EPHEMERAL_MODELS = ["UserSession", "LoginChallenge", "OneTimeCode", "PasswordToken"] as const;
type BackupModel = (typeof BACKUP_MODELS)[number];

export const BACKUP_LABELS = ["manual", "auto", "pre-restore", "upload"] as const;
export type BackupLabel = (typeof BACKUP_LABELS)[number];

export const BACKUP_NAME_RE = /^edu-logmis-(\d{4}-\d{2}-\d{2})-(\d{6})(?:-(\d{1,2}))?-(manual|auto|pre-restore|upload)\.tar\.gz$/;

const FORMAT = "edu-logmis-backup";
const FORMAT_VERSION = 1;
const PAGE = 1000;
const INSERT_BATCH = 500;
const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const TX_TIMEOUT_MS = 15 * 60_000;

export interface Manifest {
  format: typeof FORMAT;
  formatVersion: number;
  appVersion: string;
  createdAt: string;
  label: BackupLabel;
  migrations: string[];
  counts: Record<string, number>;
  files: number;
  includesFiles: boolean;
}

export interface BackupInfo {
  name: string;
  size: number;
  createdAt: Date;
  label: BackupLabel;
  manifest: Manifest | null;
}

/** A user-facing (Thai) reason a backup or restore can't go ahead. */
export class BackupError extends Error {}

// ─── Paths ───────────────────────────────────────────────────────────────────

/**
 * BACKUP_DIR, or `backups/app` next to UPLOAD_DIR — on the server
 * a sibling of the photo folder, outside the application directory.
 * Resolved lazily so `next build` needs neither variable.
 */
export function backupDir(): string {
  const dir = process.env.BACKUP_DIR;
  return dir ? path.resolve(dir) : path.join(path.dirname(uploadDir()), "backups", "app");
}

/** Full path of a stored backup; anything but a name we generate is refused. */
export function backupPath(name: string, dir = backupDir()): string {
  if (!BACKUP_NAME_RE.test(name)) throw new BackupError("ชื่อไฟล์สำรองไม่ถูกต้อง");
  return path.join(dir, name);
}

async function ensureDir(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
}

export function bangkokStamp(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}${p.minute}${p.second}`, hour: Number(p.hour) };
}

async function exists(p: string) {
  return stat(p).then(
    () => true,
    () => false,
  );
}

async function freshName(dir: string, label: BackupLabel, now = new Date()): Promise<string> {
  const { date, time } = bangkokStamp(now);
  for (let i = 1; i < 100; i++) {
    const name = `edu-logmis-${date}-${time}${i > 1 ? `-${i}` : ""}-${label}.tar.gz`;
    if (!(await exists(path.join(dir, name)))) return name;
  }
  throw new BackupError("สร้างชื่อไฟล์สำรองไม่ได้ กรุณาลองใหม่");
}

// ─── One backup/restore at a time ────────────────────────────────────────────
// Global (not module) state: instrumentation (the scheduler) and route/action
// bundles are separate module graphs in the same process.

const g = globalThis as unknown as { __eduBackupBusy?: string };

export async function exclusive<T>(what: string, fn: () => Promise<T>): Promise<T> {
  if (g.__eduBackupBusy) throw new BackupError(`ระบบกำลัง${g.__eduBackupBusy}อยู่ กรุณารอสักครู่แล้วลองใหม่`);
  g.__eduBackupBusy = what;
  try {
    return await fn();
  } finally {
    g.__eduBackupBusy = undefined;
  }
}

// ─── Schema-driven row (de)serialisation ─────────────────────────────────────

interface FieldSpec {
  name: string;
  type: string;
  kind: string;
  required: boolean;
  optionalOnInsert: boolean;
  enumValues?: readonly string[];
}

let specCache: Map<string, { id: string; fields: FieldSpec[] }> | null = null;

function specs() {
  if (specCache) return specCache;
  const enums = new Map(Prisma.dmmf.datamodel.enums.map((e) => [e.name, e.values.map((v) => v.name)]));
  specCache = new Map(
    Prisma.dmmf.datamodel.models.map((m) => {
      const fields = m.fields
        .filter((f) => f.kind === "scalar" || f.kind === "enum")
        .map((f) => ({
          name: f.name,
          type: f.type,
          kind: f.kind,
          required: f.isRequired,
          optionalOnInsert: !f.isRequired || f.hasDefaultValue || !!f.isUpdatedAt,
          enumValues: f.kind === "enum" ? enums.get(f.type) : undefined,
        }));
      const id = m.fields.find((f) => f.isId)?.name;
      if (!id) throw new Error(`model ${m.name} has no single id field`);
      return [m.name, { id, fields }];
    }),
  );
  return specCache;
}

const DECIMAL_RE = /^-?\d{1,20}(\.\d{1,10})?$/;

/** Validate one backed-up row against the CURRENT schema and convert it for createMany. */
export function coerceRow(model: string, raw: unknown): Record<string, unknown> {
  const spec = specs().get(model);
  if (!spec) throw new BackupError(`ไม่รู้จักตาราง ${model}`);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new BackupError(`ข้อมูลตาราง ${model} ไม่ถูกต้อง`);
  const row = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const bad = (f: FieldSpec) => new BackupError(`ข้อมูลตาราง ${model} คอลัมน์ ${f.name} ไม่ถูกต้อง`);
  for (const f of spec.fields) {
    const v = row[f.name];
    if (v === undefined) {
      // A column added after the backup was taken gets its default.
      if (!f.optionalOnInsert) throw bad(f);
      continue;
    }
    if (v === null) {
      if (f.required) throw bad(f);
      out[f.name] = null;
      continue;
    }
    if (f.kind === "enum") {
      if (typeof v !== "string" || !f.enumValues?.includes(v)) throw bad(f);
      out[f.name] = v;
      continue;
    }
    switch (f.type) {
      case "String":
        if (typeof v !== "string") throw bad(f);
        out[f.name] = v;
        break;
      case "Int":
        if (typeof v !== "number" || !Number.isSafeInteger(v)) throw bad(f);
        out[f.name] = v;
        break;
      case "Boolean":
        if (typeof v !== "boolean") throw bad(f);
        out[f.name] = v;
        break;
      case "DateTime": {
        const d = typeof v === "string" ? new Date(v) : null;
        if (!d || Number.isNaN(d.getTime())) throw bad(f);
        out[f.name] = d;
        break;
      }
      case "Decimal": {
        const s = typeof v === "number" ? String(v) : v;
        if (typeof s !== "string" || !DECIMAL_RE.test(s)) throw bad(f);
        out[f.name] = s;
        break;
      }
      default:
        throw new Error(`unsupported column type ${f.type} (${model}.${f.name})`);
    }
  }
  return out;
}

type Delegate = {
  findMany(args: object): Promise<Record<string, unknown>[]>;
  createMany(args: { data: Record<string, unknown>[] }): Promise<unknown>;
  deleteMany(args: object): Promise<unknown>;
};
const delegate = (db: unknown, model: string) =>
  (db as Record<string, Delegate>)[model.charAt(0).toLowerCase() + model.slice(1)];

async function appliedMigrations(db: Pick<PrismaClient, "$queryRaw">): Promise<string[]> {
  const rows = await db.$queryRaw<{ migration_name: string }[]>`
    SELECT migration_name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
    ORDER BY migration_name`;
  return rows.map((r) => r.migration_name);
}

// ─── Create ──────────────────────────────────────────────────────────────────

export interface BackupOptions {
  label: BackupLabel;
  includeFiles: boolean;
  /** Defaults: backupDir() / uploadDir(). */
  dir?: string;
  uploads?: string;
}

async function writeLine(ws: NodeJS.WritableStream, s: string) {
  if (!ws.write(s)) await once(ws, "drain");
}

/** Dump every table from one consistent snapshot into staging/<Model>.ndjson. */
async function dumpTables(db: PrismaClient, staging: string): Promise<Record<string, number>> {
  return db.$transaction(
    async (tx) => {
      const counts: Record<string, number> = {};
      for (const model of BACKUP_MODELS) {
        const { id } = specs().get(model)!;
        const ws = createWriteStream(path.join(staging, `${model}.ndjson`), { mode: 0o600 });
        const closed = once(ws, "close");
        let n = 0;
        let cursor: unknown;
        for (;;) {
          const rows = await delegate(tx, model).findMany({
            take: PAGE,
            orderBy: { [id]: "asc" },
            ...(cursor === undefined ? {} : { skip: 1, cursor: { [id]: cursor } }),
          });
          for (const r of rows) await writeLine(ws, JSON.stringify(r) + "\n");
          n += rows.length;
          if (rows.length < PAGE) break;
          cursor = rows[rows.length - 1][id];
        }
        ws.end();
        await closed;
        counts[model] = n;
      }
      return counts;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: TX_TIMEOUT_MS, maxWait: 10_000 },
  );
}

async function listFiles(dir: string, names: RegExp): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((n) => names.test(n)).sort();
  } catch {
    return [];
  }
}

export async function createBackup(db: PrismaClient, opts: BackupOptions): Promise<BackupInfo> {
  const dir = opts.dir ?? backupDir();
  await ensureDir(dir);
  const staging = await mkdtemp(path.join(dir, ".staging-"));
  const tmp = path.join(dir, `.create-${randomBytes(6).toString("hex")}.part`);
  try {
    const counts = await dumpTables(db, staging);
    const migrations = await appliedMigrations(db);
    const uploads = opts.uploads ?? (opts.includeFiles || process.env.UPLOAD_DIR ? uploadDir() : null);
    const photos = uploads && opts.includeFiles ? await listFiles(uploads, STORED_NAME_RE) : [];
    // The emblem is part of the settings, so it goes in even without photos.
    const logos = uploads ? await listFiles(uploads, LOGO_NAME_RE) : [];
    const manifest: Manifest = {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      appVersion: APP_VERSION,
      createdAt: new Date().toISOString(),
      label: opts.label,
      migrations,
      counts,
      files: photos.length,
      includesFiles: opts.includeFiles,
    };

    async function* entries(): AsyncGenerator<TarSource> {
      const m = Buffer.from(JSON.stringify(manifest, null, 2));
      yield { name: "manifest.json", size: m.length, body: () => [m] };
      for (const p of [...logos, ...photos]) {
        // Read whole (photos are small) so a photo replaced mid-backup is
        // skipped instead of failing the archive.
        const buf = await readFile(path.join(uploads!, p)).catch(() => null);
        if (buf) yield { name: `uploads/${p}`, size: buf.length, body: () => [buf] };
      }
      for (const model of BACKUP_MODELS) {
        const file = path.join(staging, `${model}.ndjson`);
        const { size } = await stat(file);
        yield { name: `db/${model}.ndjson`, size, body: () => createReadStream(file) };
      }
    }

    await pipeline(Readable.from(writeTar(entries())), createGzip({ level: 6 }), createWriteStream(tmp, { mode: 0o600 }));
    const name = await freshName(dir, opts.label);
    await rename(tmp, path.join(dir, name));
    const s = await stat(path.join(dir, name));
    return { name, size: s.size, createdAt: s.mtime, label: opts.label, manifest };
  } finally {
    await rm(staging, { recursive: true, force: true });
    await rm(tmp, { force: true });
  }
}

// ─── Read / verify ───────────────────────────────────────────────────────────

function openArchive(file: string) {
  const rs = createReadStream(file);
  const gz = createGunzip();
  rs.on("error", (e) => gz.destroy(e));
  rs.pipe(gz);
  return {
    entries: readTar(gz),
    close: () => {
      rs.destroy();
      gz.destroy();
    },
  };
}

function parseManifest(buf: Buffer): Manifest {
  const m = JSON.parse(buf.toString("utf8")) as Partial<Manifest>;
  if (m?.format !== FORMAT) throw new BackupError("ไม่ใช่ไฟล์สำรองของระบบนี้");
  if (m.formatVersion !== FORMAT_VERSION) throw new BackupError("รูปแบบไฟล์สำรองไม่รองรับ (อาจมาจากระบบเวอร์ชันใหม่กว่า)");
  if (
    !Array.isArray(m.migrations) ||
    !m.migrations.every((x) => typeof x === "string") ||
    !m.counts ||
    typeof m.counts !== "object" ||
    typeof m.createdAt !== "string"
  )
    throw new BackupError("ข้อมูลกำกับไฟล์สำรอง (manifest) ไม่ถูกต้อง");
  return m as Manifest;
}

async function firstManifest(entries: AsyncGenerator<TarEntry>): Promise<Manifest> {
  const first = await entries.next();
  if (first.done || first.value.name !== "manifest.json") throw new BackupError("ไม่ใช่ไฟล์สำรองของระบบนี้");
  return parseManifest(await readAll(first.value.body, MAX_MANIFEST_BYTES));
}

/** Wrap low-level failures (bad gzip, bad tar, bad JSON) in one Thai message. */
async function friendly<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof BackupError) throw e;
    // TypeError: invalid UTF-8 (TextDecoder fatal); Z_*: not gzip / truncated.
    const code = (e as { code?: unknown })?.code;
    if (e instanceof TarFormatError || e instanceof SyntaxError || e instanceof TypeError || (typeof code === "string" && code.startsWith("Z_"))) {
      console.error("[backup] unreadable archive", e);
      throw new BackupError("ไฟล์สำรองเสียหาย หรือไม่ใช่ไฟล์สำรองของระบบนี้");
    }
    throw e;
  }
}

/** The manifest only (cheap: the first entry of the archive). */
export async function readManifest(file: string): Promise<Manifest> {
  const a = openArchive(file);
  try {
    return await friendly(() => firstManifest(a.entries));
  } finally {
    a.close();
  }
}

export async function listBackups(dir = backupDir()): Promise<BackupInfo[]> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => BACKUP_NAME_RE.test(n));
  } catch {
    return [];
  }
  const out = await Promise.all(names.map((name) => describeBackup(dir, name)));
  return out.filter((b): b is BackupInfo => !!b).sort((a, b) => b.name.localeCompare(a.name));
}

/**
 * The newest backup taken here, or null. Uploaded files don't count: they can
 * be old or from another machine. Opens one file only.
 */
export async function latestBackup(dir = backupDir()): Promise<BackupInfo | null> {
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => BACKUP_NAME_RE.test(n) && !n.endsWith("-upload.tar.gz"));
  const name = names.sort().at(-1);
  return name ? describeBackup(dir, name) : null;
}

async function describeBackup(dir: string, name: string): Promise<BackupInfo | null> {
  const file = path.join(dir, name);
  const s = await stat(file).catch(() => null);
  if (!s?.isFile()) return null;
  const manifest = await readManifest(file).catch(() => null);
  return { name, size: s.size, createdAt: s.mtime, label: name.match(BACKUP_NAME_RE)![4] as BackupLabel, manifest };
}

function modelOf(entryName: string): BackupModel | null {
  const m = entryName.match(/^db\/([A-Za-z]+)\.ndjson$/);
  return m && (BACKUP_MODELS as readonly string[]).includes(m[1]) ? (m[1] as BackupModel) : null;
}

function photoOf(entryName: string): string | null {
  const m = entryName.match(/^uploads\/(.+)$/);
  return m && storedKind(m[1]) ? m[1] : null;
}

/**
 * Read the whole archive without writing anything: right format, a schema this
 * build can load (no migrations it doesn't know), every row valid for the
 * current schema, every table present with the row count the manifest claims.
 */
export async function verifyBackup(db: Pick<PrismaClient, "$queryRaw">, file: string): Promise<Manifest> {
  const known = new Set(await appliedMigrations(db));
  const a = openArchive(file);
  try {
    return await friendly(async () => {
      const manifest = await firstManifest(a.entries);
      const newer = manifest.migrations.filter((m) => !known.has(m));
      if (newer.length)
        throw new BackupError(`ไฟล์สำรองมาจากระบบเวอร์ชันใหม่กว่า (${manifest.appVersion}) — อัปเดตระบบก่อนจึงจะกู้คืนได้`);
      let lastModel = -1;
      for await (const e of a.entries) {
        const photo = photoOf(e.name);
        if (photo) {
          if (lastModel >= 0) throw new BackupError("ลำดับข้อมูลในไฟล์สำรองไม่ถูกต้อง");
          const buf = await readAll(e.body, MAX_PHOTO_BYTES);
          if (sniffImage(buf) !== storedKind(photo)) throw new BackupError(`ไฟล์รูป ${photo} ในไฟล์สำรองไม่ถูกต้อง`);
          continue;
        }
        const model = modelOf(e.name);
        if (!model) throw new BackupError(`ไฟล์สำรองมีข้อมูลที่ไม่รู้จัก (${e.name})`);
        const idx = BACKUP_MODELS.indexOf(model);
        if (idx <= lastModel) throw new BackupError("ลำดับข้อมูลในไฟล์สำรองไม่ถูกต้อง");
        lastModel = idx;
        let n = 0;
        for await (const line of lines(e.body)) {
          coerceRow(model, JSON.parse(line));
          n++;
        }
        if (n !== manifest.counts[model]) throw new BackupError(`จำนวนข้อมูลตาราง ${model} ไม่ตรงกับที่บันทึกไว้ — ไฟล์อาจไม่สมบูรณ์`);
      }
      if (lastModel !== BACKUP_MODELS.length - 1) throw new BackupError("ไฟล์สำรองไม่สมบูรณ์ (ข้อมูลบางตารางหายไป)");
      return manifest;
    });
  } finally {
    a.close();
  }
}

// ─── Restore ─────────────────────────────────────────────────────────────────

export interface RestoreResult {
  manifest: Manifest;
  counts: Record<string, number>;
  photos: number;
}

/**
 * Replace the whole database with the archive's contents and add its photos.
 * Call verifyBackup() first (and take a pre-restore backup); this re-checks
 * each row as it goes, and any failure rolls the database back untouched.
 */
export async function restoreBackup(db: PrismaClient, file: string, opts: { uploads?: string } = {}): Promise<RestoreResult> {
  const a = openArchive(file);
  try {
    return await friendly(async () => {
      const manifest = await firstManifest(a.entries);
      let photos = 0;
      let next = await a.entries.next();

      // Photos first: once the database commits, every photo it names is on disk.
      if (!next.done && photoOf(next.value.name)) {
        const dir = opts.uploads ?? uploadDir();
        await mkdir(dir, { recursive: true });
        while (!next.done) {
          const photo = photoOf(next.value.name);
          if (!photo) break;
          const target = path.join(dir, photo);
          if (!(await exists(target))) {
            const buf = await readAll(next.value.body, MAX_PHOTO_BYTES);
            const tmp = `${target}.${randomBytes(4).toString("hex")}.part`;
            await writeFile(tmp, buf, { mode: 0o640 });
            await rename(tmp, target);
            photos++;
          }
          next = await a.entries.next();
        }
      }

      const counts = await db.$transaction(
        async (tx) => {
          for (const model of [...EPHEMERAL_MODELS, ...[...BACKUP_MODELS].reverse()]) await delegate(tx, model).deleteMany({});
          const counts: Record<string, number> = {};
          while (!next.done) {
            const model = modelOf(next.value.name);
            if (!model) throw new BackupError(`ไฟล์สำรองมีข้อมูลที่ไม่รู้จัก (${next.value.name})`);
            let batch: Record<string, unknown>[] = [];
            let n = 0;
            for await (const line of lines(next.value.body)) {
              batch.push(coerceRow(model, JSON.parse(line)));
              if (batch.length >= INSERT_BATCH) {
                await delegate(tx, model).createMany({ data: batch });
                n += batch.length;
                batch = [];
              }
            }
            if (batch.length) await delegate(tx, model).createMany({ data: batch });
            counts[model] = n + batch.length;
            next = await a.entries.next();
          }
          for (const model of BACKUP_MODELS)
            if (counts[model] === undefined) throw new BackupError("ไฟล์สำรองไม่สมบูรณ์ (ข้อมูลบางตารางหายไป)");
          return counts;
        },
        { timeout: TX_TIMEOUT_MS, maxWait: 10_000 },
      );
      return { manifest, counts, photos };
    });
  } finally {
    a.close();
  }
}

// ─── Upload / delete / prune ─────────────────────────────────────────────────

/** Stream an uploaded archive to a temp file in the backup dir (size-capped). */
export async function receiveUpload(body: ReadableStream<Uint8Array>, maxBytes: number, dir = backupDir()): Promise<string> {
  await ensureDir(dir);
  const tmp = path.join(dir, `.upload-${randomBytes(6).toString("hex")}.part`);
  let n = 0;
  const cap = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      n += chunk.length;
      if (n > maxBytes) cb(new BackupError(`ไฟล์ใหญ่เกิน ${Math.round(maxBytes / 1024 / 1024)} MB`));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as WebReadableStream<Uint8Array>), cap, createWriteStream(tmp, { mode: 0o600 }));
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
  return tmp;
}

/** Verify an uploaded temp file and keep it as an "upload" backup, or delete it. */
export async function adoptUpload(db: PrismaClient, tmp: string, dir = backupDir()): Promise<BackupInfo> {
  try {
    const manifest = await verifyBackup(db, tmp);
    const name = await freshName(dir, "upload");
    await rename(tmp, path.join(dir, name));
    const s = await stat(path.join(dir, name));
    return { name, size: s.size, createdAt: s.mtime, label: "upload", manifest };
  } finally {
    await rm(tmp, { force: true });
  }
}

export async function deleteBackup(name: string, dir = backupDir()): Promise<void> {
  await rm(backupPath(name, dir));
}

/**
 * Drop automatic and pre-restore backups older than `keepDays` (manual and
 * uploaded ones stay until an admin deletes them), plus leftovers of
 * interrupted runs.
 */
export async function pruneBackups(keepDays: number, dir = backupDir(), now = Date.now()): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const removed: string[] = [];
  for (const name of names) {
    const m = name.match(BACKUP_NAME_RE);
    const leftover = /^\.(staging|create|upload)-/.test(name);
    if (!leftover && !(m && (m[4] === "auto" || m[4] === "pre-restore"))) continue;
    const s = await stat(path.join(dir, name)).catch(() => null);
    if (!s) continue;
    const maxAge = leftover ? 86_400_000 : keepDays * 86_400_000;
    if (now - s.mtimeMs > maxAge) {
      await rm(path.join(dir, name), { recursive: true, force: true });
      removed.push(name);
    }
  }
  return removed;
}
