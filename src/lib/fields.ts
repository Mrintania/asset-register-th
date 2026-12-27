import { z } from "zod";

// Kept free of runtime imports from lib/action (→ guard → Auth.js) so what uses
// them stays unit-testable; lib/action re-exports them for the Server Actions.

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
