import "server-only";
import { getSettings } from "@/lib/settings";
import { prisma } from "@/lib/db";
import { decryptField, hmacHex, numericCode, sameHex } from "@/lib/crypto";
import { verifyTotp } from "@/lib/totp";
import { sendMail } from "@/lib/mail";
import { otpMail } from "@/lib/email-templates";

// Second factors: TOTP (authenticator app) and a 6-digit code by e-mail.
// A user with either enabled must pass one of them on every sign-in,
// whichever first factor they used (password or Google).

export const EMAIL_CODE_MINUTES = 10;
const EMAIL_CODE_MAX_ATTEMPTS = 5;
const EMAIL_RESEND_MS = 60_000;

export interface MfaState {
  totpEnabledAt: Date | null;
  emailOtpEnabledAt: Date | null;
  email: string | null;
}

export function mfaMethods(u: MfaState): { totp: boolean; email: boolean } {
  return { totp: !!u.totpEnabledAt, email: !!u.emailOtpEnabledAt && !!u.email };
}

export function hasMfa(u: MfaState): boolean {
  const m = mfaMethods(u);
  return m.totp || m.email;
}

// ─── TOTP ─────────────────────────────────────────────────────────────────

/**
 * Check a TOTP code against the user's stored secret. `enrolled: false`
 * checks the pending secret during setup. Records the step on success so
 * the same code can't be used twice.
 */
export async function checkUserTotp(userId: string, code: string, enrolled = true): Promise<boolean> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { totpSecret: true, totpEnabledAt: true, totpLastStep: true },
  });
  if (!u?.totpSecret || (enrolled && !u.totpEnabledAt)) return false;
  const secret = decryptField(u.totpSecret);
  if (!secret) return false;
  const step = verifyTotp(secret, code, u.totpLastStep);
  if (step == null) return false;
  // Conditional write: two requests racing with the same code can't both win.
  const { count } = await prisma.user.updateMany({
    where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
    data: { totpLastStep: step },
  });
  return count === 1;
}

// ─── E-mail codes ─────────────────────────────────────────────────────────

const codeHash = (userId: string, purpose: string, code: string) => hmacHex(`${purpose}:${userId}:${code}`);

export type SendCodeResult = { ok: true } | { ok: false; reason: "too_soon" | "no_email" | "mail_failed" };

/** E-mail a fresh code (replacing any earlier one for the same purpose). */
export async function sendEmailCode(
  user: { id: string; email: string | null; displayName: string },
  purpose: string,
  kind: "login" | "enroll" | "verify",
): Promise<SendCodeResult> {
  if (!user.email) return { ok: false, reason: "no_email" };
  const last = await prisma.oneTimeCode.findFirst({
    where: { userId: user.id, purpose },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (last && Date.now() - last.createdAt.getTime() < EMAIL_RESEND_MS) return { ok: false, reason: "too_soon" };
  const code = numericCode(6);
  const now = new Date();
  await prisma.$transaction([
    prisma.oneTimeCode.deleteMany({ where: { OR: [{ userId: user.id, purpose }, { expiresAt: { lt: now } }] } }),
    prisma.oneTimeCode.create({
      data: {
        userId: user.id,
        purpose,
        codeHash: codeHash(user.id, purpose, code),
        expiresAt: new Date(now.getTime() + EMAIL_CODE_MINUTES * 60_000),
      },
    }),
  ]);
  try {
    await sendMail(otpMail(await getSettings(), user.email, user.displayName, code, EMAIL_CODE_MINUTES, kind));
    return { ok: true };
  } catch (err) {
    console.error("[mfa] failed to send e-mail code", err);
    // Let the user retry at once instead of waiting out the resend throttle.
    await prisma.oneTimeCode.deleteMany({ where: { userId: user.id, purpose } });
    return { ok: false, reason: "mail_failed" };
  }
}

/** Verify (and on success, use up) the current code for this purpose. */
export async function checkEmailCode(userId: string, purpose: string, code: string): Promise<boolean> {
  const c = code.replace(/\s/g, "");
  const row = await prisma.oneTimeCode.findFirst({
    where: { userId, purpose, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!row || row.attempts >= EMAIL_CODE_MAX_ATTEMPTS) return false;
  if (/^\d{6}$/.test(c) && sameHex(row.codeHash, codeHash(userId, purpose, c))) {
    const { count } = await prisma.oneTimeCode.deleteMany({ where: { id: row.id } });
    return count === 1;
  }
  await prisma.oneTimeCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } }).catch(() => {});
  return false;
}
