import "server-only";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { ForbiddenError } from "@/lib/guard";

export { parseId } from "@/lib/ids";

/** Uniform result for Server Actions consumed by client forms (→ toast). */
export type ActionResult<T = undefined> =
  | { ok: true; message: string; data?: T }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export const ok = <T,>(message: string, data?: T): ActionResult<T> => ({ ok: true, message, data });
export const fail = (message: string, fieldErrors?: Record<string, string>): ActionResult<never> => ({
  ok: false,
  message,
  fieldErrors,
});

/** Map thrown errors to a user-facing Thai message; never leak internals. */
export function toActionError(err: unknown): ActionResult<never> {
  if (err instanceof ForbiddenError) return fail(err.message);
  if (err instanceof z.ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join(".");
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return fail("ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบ", fieldErrors);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return fail("ข้อมูลซ้ำกับที่มีอยู่แล้ว (เช่น เลขที่ใบเบิก)");
    if (err.code === "P2003") return fail("ไม่สามารถลบได้ เพราะมีข้อมูลอื่นอ้างอิงอยู่");
    if (err.code === "P2025") return fail("ไม่พบข้อมูล อาจถูกลบไปแล้ว");
  }
  console.error("[action] unexpected error", err);
  return fail("เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่");
}

/** FormData → plain object of strings (multi-value keys keep the last value). */
export function formToObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$ACTION")) o[k] = v;
  return o;
}

// Common zod helpers for form strings
export const optStr = (max = 191) =>
  z
    .string()
    .trim()
    .max(max, `ยาวเกิน ${max} ตัวอักษร`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const reqStr = (label: string, max = 191) =>
  z.string({ error: `กรุณากรอก${label}` }).trim().min(1, `กรุณากรอก${label}`).max(max, `ยาวเกิน ${max} ตัวอักษร`);

export const optDate = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      ctx.addIssue({ code: "custom", message: "รูปแบบวันที่ไม่ถูกต้อง" });
      return z.NEVER;
    }
    return new Date(`${v}T00:00:00.000Z`);
  });

export const money = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    const n = Number((v ?? "0").replace(/,/g, "") || "0");
    if (!Number.isFinite(n) || n < 0 || n > 9_999_999_999) {
      ctx.addIssue({ code: "custom", message: "จำนวนเงินไม่ถูกต้อง" });
      return z.NEVER;
    }
    return Math.round(n * 100) / 100;
  });
