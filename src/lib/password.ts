import { hash, parseOptions, verify } from "@node-rs/argon2";
import { z } from "zod";

// ─── Argon2id password hashing ──────────────────────────────────────────────
// Parameters are pinned explicitly rather than relying on library defaults, so
// a library upgrade can never silently weaken them. 64 MiB / 3 passes is above
// the OWASP minimum (19 MiB / t=2); logins here are rare and low-concurrency,
// so the VPS can afford the memory.
//
// `algorithm` is omitted on purpose: `Algorithm` is a `const enum`, which
// breaks under `isolatedModules`. The library default IS Argon2id — the unit
// test asserts every hash starts with `$argon2id$`.
export const ARGON2_OPTIONS = {
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  outputLen: 32,
} as const;

const ARGON2ID = 2; // Algorithm.Argon2id

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    // Malformed hash in the DB — treat as a failed login, never a 500.
    return false;
  }
}

/**
 * Stored instead of a hash for accounts that must not sign in until an admin
 * sets their password (demo accounts). Not a PHC string, so it can never verify.
 */
export const NO_PASSWORD = "!";

export const ARGON2_PREFIX = "$argon2";

export function hasUsablePassword(passwordHash: string): boolean {
  return passwordHash.startsWith(ARGON2_PREFIX);
}

/** True when a stored hash was made with weaker/different params than today's. */
export function needsRehash(passwordHash: string): boolean {
  try {
    const p = parseOptions(passwordHash);
    return (
      p.algorithm !== ARGON2ID ||
      p.memoryCost < ARGON2_OPTIONS.memoryCost ||
      p.timeCost < ARGON2_OPTIONS.timeCost ||
      p.outputLen < ARGON2_OPTIONS.outputLen
    );
  } catch {
    return true;
  }
}

// A real hash of a value nobody holds. Verifying against it on the
// "no such user / disabled user" path makes those responses take as long as a
// wrong password, so response time can't be used to enumerate usernames.
// Lazy: hashing at module load would run during `next build`.
let dummyHash: Promise<string> | null = null;

export async function verifyPasswordDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword("edu-asset-timing-equaliser-not-a-credential");
  await verifyPassword(await dummyHash, password);
  return false;
}

// ─── Policy ──────────────────────────────────────────────────────────────────

const COMMON_PASSWORDS = new Set([
  "123456789012", "password1234", "qwertyuiop12", "admin1234567", "p@ssw0rd1234",
  "password123456", "administrator", "passw0rd1234", "1234567890ab", "iloveyou1234",
]);

/** Password rules: ≥12 chars, not common, must not contain the username/name. */
export function passwordSchema(identity: string[] = []) {
  return z
    .string()
    .min(12, "รหัสผ่านต้องยาวอย่างน้อย 12 ตัวอักษร")
    .max(128, "รหัสผ่านยาวเกินไป")
    .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), "รหัสผ่านนี้คาดเดาง่ายเกินไป")
    .refine(
      (v) =>
        identity
          .map((s) => s.trim().toLowerCase())
          .filter((s) => s.length >= 3)
          .every((s) => !v.toLowerCase().includes(s)),
      "รหัสผ่านต้องไม่มีชื่อผู้ใช้หรือชื่อจริงอยู่ในนั้น",
    );
}
