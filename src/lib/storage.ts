import "server-only";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const FULL_PX = 1600;
const THUMB_PX = 320;

// Stored names only ever come from newStem(); anything else is refused
// before touching the filesystem (no traversal, no arbitrary file reads).
export const STORED_NAME_RE = /^ASSET_[A-Za-z0-9-]{1,64}_\d{13}_[a-f0-9]{6}(_thumb)?\.jpg$/;

// The organisation's emblem: named by content hash, so a new one never shows
// a stale cached copy. Kept apart from asset photos (different access rules).
export const LOGO_NAME_RE = /^LOGO_[a-f0-9]{32}\.png$/;

/** Image type a stored file must have, or null when the name isn't ours. */
export const storedKind = (name: string): ImageKind | null =>
  STORED_NAME_RE.test(name) ? "jpeg" : LOGO_NAME_RE.test(name) ? "png" : null;

/**
 * Resolved lazily (not at import) so `next build` never needs UPLOAD_DIR.
 * Production points this OUTSIDE the release directory so deploys can't wipe it.
 */
export function uploadDir(): string {
  const dir = process.env.UPLOAD_DIR;
  if (!dir) throw new Error("UPLOAD_DIR is not set");
  return path.resolve(dir);
}

export type ImageKind = "jpeg" | "png" | "webp";

/** Identify by magic bytes — the client's MIME type and file name are not trusted. */
export function sniffImage(buf: Uint8Array): ImageKind | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  )
    return "png";
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  )
    return "webp";
  return null;
}

export class ImageRejectedError extends Error {}

/**
 * Validate → decode → re-encode to JPEG. Re-encoding drops EXIF/GPS (sharp
 * strips metadata unless asked to keep it) and any payload smuggled after the
 * image data. `rotate()` applies the camera's orientation before stripping.
 */
export async function saveAssetImage(
  assetCode: string,
  file: File,
): Promise<{ imageFileName: string; thumbFileName: string }> {
  if (file.size === 0) throw new ImageRejectedError("ไม่พบไฟล์รูปภาพ");
  if (file.size > MAX_IMAGE_BYTES) throw new ImageRejectedError("ไฟล์รูปภาพต้องมีขนาดไม่เกิน 10 MB");
  const buf = Buffer.from(await file.arrayBuffer());
  if (!sniffImage(buf)) throw new ImageRejectedError("รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP เท่านั้น");

  let full: Buffer, thumb: Buffer;
  try {
    const img = sharp(buf, { failOn: "error", limitInputPixels: 50_000_000 }).rotate();
    full = await img
      .clone()
      .resize(FULL_PX, FULL_PX, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    thumb = await img
      .clone()
      .resize(THUMB_PX, THUMB_PX, { fit: "cover", position: "attention" })
      .jpeg({ quality: 76, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new ImageRejectedError("ไฟล์รูปภาพเสียหายหรือไม่ใช่รูปภาพ");
  }

  const { imageFileName, thumbFileName } = newNames(assetCode);

  const dir = uploadDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, imageFileName), full, { mode: 0o640 });
  await writeFile(path.join(dir, thumbFileName), thumb, { mode: 0o640 });
  return { imageFileName, thumbFileName };
}

/** Validate → re-encode the emblem to a PNG (keeps transparency, drops metadata). */
export async function saveLogo(file: File): Promise<string> {
  if (file.size === 0) throw new ImageRejectedError("กรุณาเลือกไฟล์ตราหน่วย");
  if (file.size > MAX_IMAGE_BYTES) throw new ImageRejectedError("ไฟล์รูปภาพต้องมีขนาดไม่เกิน 10 MB");
  const buf = Buffer.from(await file.arrayBuffer());
  if (!sniffImage(buf)) throw new ImageRejectedError("รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP เท่านั้น");
  let png: Buffer;
  try {
    png = await sharp(buf, { failOn: "error", limitInputPixels: 50_000_000 })
      .rotate()
      .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  } catch {
    throw new ImageRejectedError("ไฟล์รูปภาพเสียหายหรือไม่ใช่รูปภาพ");
  }
  const name = `LOGO_${createHash("sha256").update(png).digest("hex").slice(0, 32)}.png`;
  const dir = uploadDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), png, { mode: 0o640 });
  return name;
}

/** Fresh, unguessable pair of stored names for an asset's photo. */
function newNames(assetCode: string): { imageFileName: string; thumbFileName: string } {
  const safeCode = assetCode.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "X";
  const stem = `ASSET_${safeCode}_${Date.now()}_${randomBytes(3).toString("hex")}`;
  return { imageFileName: `${stem}.jpg`, thumbFileName: `${stem}_thumb.jpg` };
}

/**
 * Give an existing photo new names on disk, then run `commit` (the DB update
 * that points the asset at them). Used when a photo stops being public: every
 * URL a proxy (Cloudflare) or browser may have cached now 404s at the origin.
 * If a rename or `commit` fails, the files are moved back so disk and DB
 * never disagree. Returns false when there was nothing to rename.
 */
export async function renameStoredImage(
  assetCode: string,
  current: { imageFileName: string | null; thumbFileName: string | null },
  commit: (next: { imageFileName: string; thumbFileName: string }) => Promise<unknown>,
): Promise<boolean> {
  const { imageFileName, thumbFileName } = current;
  if (!imageFileName || !thumbFileName) return false;
  if (!STORED_NAME_RE.test(imageFileName) || !STORED_NAME_RE.test(thumbFileName)) return false;
  const next = newNames(assetCode);
  const dir = uploadDir();
  const moves: [string, string][] = [
    [imageFileName, next.imageFileName],
    [thumbFileName, next.thumbFileName],
  ];
  const done: [string, string][] = [];
  try {
    for (const [from, to] of moves) {
      await rename(path.join(dir, from), path.join(dir, to));
      done.push([from, to]);
    }
    await commit(next);
    return true;
  } catch (e) {
    for (const [from, to] of done.reverse()) await rename(path.join(dir, to), path.join(dir, from)).catch(() => {});
    throw e;
  }
}

export async function deleteStoredFiles(...names: (string | null | undefined)[]): Promise<void> {
  const dir = uploadDir();
  await Promise.all(
    names
      .filter((n): n is string => !!n && storedKind(n) !== null)
      .map((n) => rm(path.join(dir, n), { force: true }).catch(() => {})),
  );
}

export async function readStoredFile(name: string): Promise<Buffer | null> {
  if (!storedKind(name)) return null;
  try {
    return await readFile(path.join(uploadDir(), name));
  } catch {
    return null;
  }
}

