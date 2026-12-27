import "server-only";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { ForbiddenError } from "@/lib/guard";

export { parseId } from "@/lib/ids";
export { money, optDate, optStr, reqStr } from "@/lib/fields";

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
    if (err.code === "P2002") return fail("ข้อมูลซ้ำกับที่มีอยู่แล้ว");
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
