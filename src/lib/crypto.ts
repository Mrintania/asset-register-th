import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

// Small crypto helpers shared by login challenges, e-mailed codes, password
// links and TOTP secrets. Everything that touches a secret is keyed off
// AUTH_SECRET, so rotating it invalidates outstanding links/codes and makes
// stored TOTP secrets unreadable (users then re-enrol their authenticator).

function authSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return s;
}

/** URL-safe random token (default 32 bytes = 256 bits). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(v: string): string {
  return createHash("sha256").update(v).digest("hex");
}

export function hmacHex(v: string): string {
  return createHmac("sha256", authSecret()).update(v).digest("hex");
}

/** Constant-time comparison of two hex digests. */
export function sameHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** Uniform n-digit numeric code (no modulo bias). */
export function numericCode(digits = 6): string {
  const max = 10 ** digits;
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  for (;;) {
    const n = randomBytes(4).readUInt32BE(0);
    if (n < limit) return String(n % max).padStart(digits, "0");
  }
}

// ─── Field encryption (AES-256-GCM) ─────────────────────────────────────────

let key: Buffer | null = null;
function fieldKey(): Buffer {
  key ??= Buffer.from(hkdfSync("sha256", authSecret(), "edu-asset", "field-encryption-v1", 32));
  return key;
}

/** "v1.<iv>.<tag>.<ciphertext>" (base64url parts). */
export function encryptField(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", fieldKey(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), ct].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** null when the value is malformed or was encrypted under another AUTH_SECRET. */
export function decryptField(stored: string): string | null {
  const [v, iv, tag, ct] = stored.split(".");
  if (v !== "v1" || !iv || !tag || !ct) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", fieldKey(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Test hook: AUTH_SECRET changed. */
export function resetFieldKey(): void {
  key = null;
}
