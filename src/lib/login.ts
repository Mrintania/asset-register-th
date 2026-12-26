import "server-only";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { hasMfa } from "@/lib/mfa";
import { hashPassword, hasUsablePassword, needsRehash, verifyPassword, verifyPasswordDummy } from "@/lib/password";

// Sign-in is a two-stage process:
//
//   first factor (password → verifyPasswordLogin, or Google → lib/google.ts)
//     → startLogin(): LoginChallenge row + httpOnly cookie holding its token
//     → second factor if the user has MFA (/login/mfa)
//     → finishLogin() (lib/login-finish.ts): signIn("credentials", { ticket })
//
// The Credentials provider accepts ONLY a finished challenge's ticket, never a
// username/password, so posting straight to /api/auth/callback/credentials
// can't skip the rate limits in the login action or the second factor.

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;
const CHALLENGE_MS = 10 * 60 * 1000;
export const CHALLENGE_MAX_ATTEMPTS = 5;

const httpsSite = (process.env.AUTH_URL ?? "").startsWith("https://");
// __Host- : Secure, path=/, no Domain — can't be planted from a sibling subdomain.
export const CHALLENGE_COOKIE = httpsSite ? "__Host-edu-login" : "edu-login";

export type LoginMethod = "password" | "google";

const loginUserSelect = {
  id: true,
  username: true,
  displayName: true,
  email: true,
  isActive: true,
  totpEnabledAt: true,
  emailOtpEnabledAt: true,
} as const;

/**
 * Password check with lockout, timing equalisation and audit — the first
 * factor of a password sign-in. Returns the user, or null for any failure
 * (the caller shows one generic message).
 */
export async function verifyPasswordLogin(username: string, password: string) {
  const user = await prisma.user.findUnique({ where: { username } });

  const fail = async (reason: string, userId?: string) => {
    await logAudit({
      action: "เข้าสู่ระบบไม่สำเร็จ",
      entityType: "AUTH",
      entityId: userId ?? null,
      detail: { username, reason },
      actor: null,
    });
    return null;
  };

  if (!user || !user.isActive || !hasUsablePassword(user.passwordHash)) {
    await verifyPasswordDummy(password);
    return fail(!user ? "unknown_user" : !user.isActive ? "inactive" : "no_password", user?.id);
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await verifyPasswordDummy(password);
    return fail("locked", user.id);
  }

  if (!(await verifyPassword(user.passwordHash, password))) {
    // Atomic increment: parallel guesses can't each read the same count
    // and slip past the lockout threshold together.
    const { failedLogins } = await prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    const locked = failedLogins >= MAX_FAILED;
    if (locked) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) },
      });
    }
    return fail(locked ? "bad_password_locked" : "bad_password", user.id);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLogins: 0,
      lockedUntil: null,
      // Transparently upgrade hashes made with older/weaker params.
      ...(needsRehash(user.passwordHash) ? { passwordHash: await hashPassword(password) } : {}),
    },
  });
  return prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: loginUserSelect });
}

/** Active user whose work e-mail matches a verified Google account, or null. */
export function findUserByEmail(email: string) {
  return prisma.user.findUnique({ where: { email: email.toLowerCase() }, select: loginUserSelect });
}

type LoginUser = NonNullable<Awaited<ReturnType<typeof findUserByEmail>>>;

/** First factor passed: open a challenge and hand its token to the browser. */
export async function startLogin(
  user: LoginUser,
  method: LoginMethod,
  remember: boolean,
): Promise<{ token: string; mfaRequired: boolean }> {
  const token = randomToken();
  const mfaRequired = hasMfa(user);
  const now = new Date();
  await prisma.$transaction([
    prisma.loginChallenge.deleteMany({ where: { OR: [{ userId: user.id }, { expiresAt: { lt: now } }] } }),
    prisma.loginChallenge.create({
      data: {
        tokenHash: sha256Hex(token),
        userId: user.id,
        method,
        remember,
        mfaRequired,
        expiresAt: new Date(now.getTime() + CHALLENGE_MS),
      },
    }),
  ]);
  (await cookies()).set(CHALLENGE_COOKIE, token, {
    httpOnly: true,
    secure: httpsSite,
    sameSite: "lax",
    path: "/",
    maxAge: CHALLENGE_MS / 1000,
  });
  return { token, mfaRequired };
}

/** The pending challenge of this browser (cookie), with its user. */
export async function readChallenge() {
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (!token || token.length > 128) return null;
  const ch = await prisma.loginChallenge.findUnique({
    where: { tokenHash: sha256Hex(token) },
    include: { user: { select: loginUserSelect } },
  });
  if (!ch || ch.expiresAt <= new Date() || !ch.user.isActive) return null;
  return { ...ch, token };
}

export async function clearChallengeCookie(): Promise<void> {
  (await cookies()).delete(CHALLENGE_COOKIE);
}

/** "Cancel" on the second-factor page: forget this sign-in attempt. */
export async function dropChallenge(): Promise<void> {
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (token && token.length <= 128) await prisma.loginChallenge.deleteMany({ where: { tokenHash: sha256Hex(token) } });
  await clearChallengeCookie();
}

export async function passChallenge(id: string): Promise<void> {
  await prisma.loginChallenge.update({ where: { id }, data: { mfaPassedAt: new Date() } });
}

/** Count a wrong code; returns true when the challenge is now used up. */
export async function failChallenge(id: string): Promise<boolean> {
  const ch = await prisma.loginChallenge
    .update({ where: { id }, data: { attempts: { increment: 1 } }, select: { attempts: true } })
    .catch(() => null);
  if (!ch || ch.attempts >= CHALLENGE_MAX_ATTEMPTS) {
    await prisma.loginChallenge.deleteMany({ where: { id } });
    return true;
  }
  return false;
}

/**
 * Exchange a finished challenge for its user — exactly once. Called by the
 * Credentials provider's authorize().
 */
export async function consumeChallenge(token: string) {
  if (!token || token.length > 128) return null;
  const ch = await prisma.loginChallenge.findUnique({
    where: { tokenHash: sha256Hex(token) },
    select: { id: true, userId: true, method: true, remember: true, mfaRequired: true, mfaPassedAt: true, expiresAt: true },
  });
  if (!ch || ch.expiresAt <= new Date() || (ch.mfaRequired && !ch.mfaPassedAt)) return null;
  const { count } = await prisma.loginChallenge.deleteMany({ where: { id: ch.id } });
  if (count !== 1) return null;
  const user = await prisma.user.findUnique({
    where: { id: ch.userId },
    select: { id: true, displayName: true, role: true, isActive: true, sessionVersion: true },
  });
  if (!user?.isActive) return null;
  return { user, method: ch.method as LoginMethod, remember: ch.remember };
}
