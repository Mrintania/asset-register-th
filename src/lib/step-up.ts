import "server-only";
import { prisma } from "@/lib/db";
import { hasUsablePassword, verifyPassword } from "@/lib/password";
import { checkEmailCode, checkUserTotp, mfaMethods } from "@/lib/mfa";

// Re-authentication before a change to the account's own sign-in factors.
// A live session alone is not enough: whoever holds a stolen cookie (or an
// unlocked browser) must not be able to remove MFA, plant their own
// authenticator, or add a password the owner doesn't know.

/** E-mail code purpose for step-up (separate from login and enrolment codes). */
export const STEP_UP_EMAIL = "step-up";

/**
 * What the account must prove. If a second factor is enabled, a code from
 * one of them; otherwise the current password. An account with neither
 * (Google-only, no MFA) has nothing stronger than the session to ask for.
 */
export type StepUp =
  | { kind: "factor"; totp: boolean; email: boolean }
  | { kind: "password" }
  | { kind: "none" };

export interface StepUpState {
  passwordHash: string;
  totpEnabledAt: Date | null;
  emailOtpEnabledAt: Date | null;
  email: string | null;
}

export const STEP_UP_SELECT = { passwordHash: true, totpEnabledAt: true, emailOtpEnabledAt: true, email: true } as const;

export function stepUpFor(u: StepUpState): StepUp {
  const m = mfaMethods(u);
  if (m.totp || m.email) return { kind: "factor", totp: m.totp, email: m.email };
  if (hasUsablePassword(u.passwordHash)) return { kind: "password" };
  return { kind: "none" };
}

/**
 * Check the proof in `fd` (`code` or `currentPassword`) against what the
 * account requires right now. Codes are used up on success.
 */
export async function checkStepUp(userId: string, fd: FormData): Promise<{ ok: boolean; req: StepUp }> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: STEP_UP_SELECT });
  const req = stepUpFor(u);
  if (req.kind === "none") return { ok: true, req };
  if (req.kind === "password") {
    const pw = String(fd.get("currentPassword") ?? "");
    return { ok: !!pw && pw.length <= 128 && (await verifyPassword(u.passwordHash, pw)), req };
  }
  const code = String(fd.get("code") ?? "").replace(/\s/g, "").slice(0, 12);
  if (!code) return { ok: false, req };
  if (req.totp && (await checkUserTotp(userId, code))) return { ok: true, req };
  return { ok: req.email && (await checkEmailCode(userId, STEP_UP_EMAIL, code)), req };
}
