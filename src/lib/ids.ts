import { z } from "zod";

// Kept free of runtime imports from lib/action (→ guard → Auth.js) so it
// stays unit-testable; lib/action re-exports it for the Server Actions.

const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "รหัสอ้างอิงไม่ถูกต้อง");

/**
 * Runtime check for ids passed as Server Action arguments (`action.bind(null, id)`).
 * The TypeScript type is not enforced at the wire: the caller can send any
 * JSON value, and an object such as `{ equals: id }` is a valid Prisma filter.
 */
export function parseId(raw: unknown): string {
  return idSchema.parse(raw);
}
