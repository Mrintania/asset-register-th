// Sign-in building blocks against the real schema: challenge tickets are
// single-use and gated on MFA, password links are single-use, e-mail codes and
// TOTP codes can't be replayed. Runs against TEST_DATABASE_URL only.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);
// lib/db reuses globalThis.prisma — point it at the test database.
if (url) (globalThis as unknown as { prisma: PrismaClient }).prisma = prisma;
process.env.AUTH_SECRET ||= "integration-test-secret-integration-test";
// Prisma Client loads the project's .env on import; never let a test reach the
// real SMTP server (lib/mail prints to the console when SMTP_HOST is unset).
delete process.env.SMTP_HOST;

describe.skipIf(!url)("auth flow", () => {
  let userId = "";
  const lib = async () => ({
    login: await import("@/lib/login"),
    tokens: await import("@/lib/password-token"),
    mfa: await import("@/lib/mfa"),
    crypto: await import("@/lib/crypto"),
    totp: await import("@/lib/totp"),
  });

  beforeAll(async () => {
    userId = (
      await prisma.user.create({
        data: { username: "authflow.test", displayName: "Auth Flow", email: "authflow@signalschool.ac.th", passwordHash: "!" },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("redeems a challenge once, and only after MFA when required", async () => {
    const { login, crypto } = await lib();
    const token = crypto.randomToken();
    const ch = await prisma.loginChallenge.create({
      data: { tokenHash: crypto.sha256Hex(token), userId, method: "password", mfaRequired: true, expiresAt: new Date(Date.now() + 60_000) },
    });
    expect(await login.consumeChallenge(token)).toBeNull();
    await login.passChallenge(ch.id);
    expect((await login.consumeChallenge(token))?.user.id).toBe(userId);
    expect(await login.consumeChallenge(token)).toBeNull();
  });

  it("drops a challenge after too many wrong codes", async () => {
    const { login, crypto } = await lib();
    const ch = await prisma.loginChallenge.create({
      data: { tokenHash: crypto.sha256Hex(crypto.randomToken()), userId, method: "google", mfaRequired: true, expiresAt: new Date(Date.now() + 60_000) },
    });
    for (let i = 1; i < login.CHALLENGE_MAX_ATTEMPTS; i++) expect(await login.failChallenge(ch.id)).toBe(false);
    expect(await login.failChallenge(ch.id)).toBe(true);
    expect(await prisma.loginChallenge.count({ where: { id: ch.id } })).toBe(0);
  });

  it("uses a password link once and revokes older links", async () => {
    const { tokens } = await lib();
    const first = new URL(await tokens.issuePasswordToken(userId, "reset")).searchParams.get("token")!;
    const second = new URL(await tokens.issuePasswordToken(userId, "invite")).searchParams.get("token")!;
    expect(await tokens.findPasswordToken(first)).toBeNull();
    const t = await tokens.findPasswordToken(second);
    expect(t?.purpose).toBe("invite");
    expect(await tokens.consumePasswordToken(t!.id)).toBe(true);
    expect(await tokens.consumePasswordToken(t!.id)).toBe(false);
    expect(await tokens.findPasswordToken(second)).toBeNull();
  });

  it("checks e-mail codes once, with a resend throttle", async () => {
    const { mfa } = await lib();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const user = { id: userId, email: "authflow@signalschool.ac.th", displayName: "Auth Flow" };
    expect(await mfa.sendEmailCode(user, "test-purpose", "login")).toEqual({ ok: true });
    expect(await mfa.sendEmailCode(user, "test-purpose", "login")).toEqual({ ok: false, reason: "too_soon" });
    const code = String(info.mock.calls[0][0]).match(/: (\d{6})/)![1];
    info.mockRestore();
    expect(await mfa.checkEmailCode(userId, "test-purpose", code === "000000" ? "111111" : "000000")).toBe(false);
    expect(await mfa.checkEmailCode(userId, "other-purpose", code)).toBe(false);
    expect(await mfa.checkEmailCode(userId, "test-purpose", code)).toBe(true);
    expect(await mfa.checkEmailCode(userId, "test-purpose", code)).toBe(false);
  });

  it("accepts a TOTP code once", async () => {
    const { mfa, crypto, totp } = await lib();
    const secret = totp.newTotpSecret();
    await prisma.user.update({ where: { id: userId }, data: { totpSecret: crypto.encryptField(secret), totpEnabledAt: null, totpLastStep: null } });
    const code = totp.totpAt(secret, totp.currentStep());
    expect(await mfa.checkUserTotp(userId, code)).toBe(false); // not enrolled yet
    expect(await mfa.checkUserTotp(userId, code, false)).toBe(true); // enrolment check
    expect(await mfa.checkUserTotp(userId, code, false)).toBe(false); // replay
  });
});
