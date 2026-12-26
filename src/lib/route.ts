import "server-only";
import type { NextRequest } from "next/server";
import { assertUser, ForbiddenError, type CurrentUser } from "@/lib/guard";
import type { Capability } from "@/lib/rbac";
import { rateLimit } from "@/lib/rate-limit";
import { BusyError } from "@/lib/async";

const text = (body: string, status: number, headers: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers } });

/**
 * Route Handler wrapper for staff endpoints: authorises, applies a per-user
 * rate limit, and turns every failure into a plain response without stack
 * traces or internals (unexpected errors are logged server-side only).
 */
export function withUser<Ctx>(
  cap: Capability,
  opts: { limit?: { max: number; windowMs: number; key: string } },
  handler: (req: NextRequest, user: CurrentUser, ctx: Ctx) => Promise<Response>,
) {
  return async (req: NextRequest, ctx: Ctx): Promise<Response> => {
    let user: CurrentUser;
    try {
      user = await assertUser(cap);
    } catch (e) {
      if (e instanceof ForbiddenError) return text(e.message, 403);
      console.error("[route] auth check failed", e);
      return text("Internal Server Error", 500);
    }
    if (opts.limit) {
      const r = rateLimit(`${opts.limit.key}:${user.id}`, opts.limit.max, opts.limit.windowMs);
      if (!r.ok) return text("ขอบ่อยเกินไป กรุณารอสักครู่", 429, { "Retry-After": String(r.retryAfterSec) });
    }
    try {
      return await handler(req, user, ctx);
    } catch (e) {
      if (e instanceof BusyError) return text("ระบบกำลังสร้างรายงานอื่นอยู่ กรุณาลองใหม่ในอีกสักครู่", 503, { "Retry-After": "10" });
      console.error("[route] unexpected error", e);
      return text("Internal Server Error", 500);
    }
  };
}
