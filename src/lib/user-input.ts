import "server-only";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import type { ActionResult } from "@/lib/action";

// Field rules shared by the user form and the bulk import. Kept free of
// runtime imports from lib/action (→ guard → Auth.js) so the import parser
// stays unit-testable.

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,64}$/, "ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - (3–64 ตัว)");

/** Optional e-mail: "" → null, otherwise a lower-cased valid address. */
export const optEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(191, "อีเมลยาวเกินไป")
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    if (!z.email().safeParse(v).success) {
      ctx.addIssue({ code: "custom", message: "รูปแบบอีเมลไม่ถูกต้อง" });
      return z.NEVER;
    }
    return v;
  });

/** Duplicate username/e-mail → a message that says which one. */
export function uniqueViolation(e: unknown): ActionResult<never> | null {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== "P2002") return null;
  const target = JSON.stringify(e.meta?.target ?? "");
  const field = target.includes("email") ? "email" : target.includes("username") ? "username" : null;
  if (!field) return null;
  const message = field === "email" ? "อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว" : "ชื่อผู้ใช้นี้มีอยู่แล้ว";
  return { ok: false, message, fieldErrors: { [field]: message } };
}
