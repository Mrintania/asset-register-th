import "server-only";
import { prisma } from "@/lib/db";

// Server-side session rows (prisma UserSession). The JWT cookie only carries
// the row id ("sid"); deleting the row ends that browser's session at once.

const DAY_MS = 24 * 60 * 60 * 1000;
/** Remembered sessions end after this long without use (sliding). */
export const REMEMBER_MS = (Number(process.env.AUTH_SESSION_DAYS) || 30) * DAY_MS;
/** Unticked "remember me": hard stop this long after sign-in. */
export const SHORT_MS = 8 * 60 * 60 * 1000;
/** Sliding expiry is written at most this often per session (not every request). */
const TOUCH_EVERY_MS = 5 * 60 * 1000;

export async function createSession(
  userId: string,
  remember: boolean,
  ctx: { ip: string | null; userAgent: string | null },
): Promise<string> {
  const now = Date.now();
  // Housekeeping on the (rare) login path keeps the table small.
  await prisma.userSession.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
  const s = await prisma.userSession.create({
    data: {
      userId,
      remember,
      expiresAt: new Date(now + (remember ? REMEMBER_MS : SHORT_MS)),
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    },
    select: { id: true },
  });
  return s.id;
}

/** Slide a remembered session's expiry forward; throttled, best-effort. */
export function touchSession(s: { id: string; remember: boolean; lastSeenAt: Date }): void {
  const now = Date.now();
  if (now - s.lastSeenAt.getTime() < TOUCH_EVERY_MS) return;
  prisma.userSession
    .update({
      where: { id: s.id },
      data: { lastSeenAt: new Date(now), ...(s.remember ? { expiresAt: new Date(now + REMEMBER_MS) } : {}) },
    })
    .catch(() => {}); // row deleted meanwhile (logout/revoke) — nothing to slide
}

export function revokeSession(id: string) {
  return prisma.userSession.deleteMany({ where: { id } });
}

/** "Sign out everywhere" for one user (deactivation, password reset, admin action). */
export function revokeUserSessions(userId: string) {
  return prisma.userSession.deleteMany({ where: { userId } });
}
