// Regression tests for the 2026-10 security audit (v1.5.1):
//  - MFA changes need a second factor or the password, not just a session;
//  - set-password links die when the e-mail or password changes;
//  - an id sent as an object (a Prisma filter) is rejected before any write.
// Server Actions run against TEST_DATABASE_URL with the session guard stubbed.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);
if (url) (globalThis as unknown as { prisma: PrismaClient }).prisma = prisma;
process.env.AUTH_SECRET ||= "integration-test-secret-integration-test";
// Prisma Client loads the project's .env on import; never let a test reach the
// real SMTP server (lib/mail prints to the console when SMTP_HOST is unset).
delete process.env.SMTP_HOST;

const h = vi.hoisted(() => ({
  actor: null as null | {
    id: string;
    username: string;
    displayName: string;
    role: "ADMIN" | "STAFF" | "SECTION" | "AUDITOR";
    sectionId: string | null;
    sectionName: string | null;
    sessionId: string;
  },
}));
vi.mock("@/lib/guard", () => {
  class ForbiddenError extends Error {}
  const current = async () => {
    if (!h.actor) throw new ForbiddenError("no session");
    return h.actor;
  };
  return { ForbiddenError, assertUser: current, requireUser: current, currentUser: current };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const PASSWORD = "correct horse battery staple 42";

describe.skipIf(!url)("security fixes (2026-10 audit)", () => {
  const ids = { admin: "", user: "", cat: "", loc: "", asset: "" };
  const as = (id: string, role: "ADMIN" | "STAFF" = "STAFF") =>
    (h.actor = { id, username: id, displayName: id, role, sectionId: null, sectionName: null, sessionId: "test-session" });

  beforeAll(async () => {
    const { hashPassword } = await import("@/lib/password");
    const hash = await hashPassword(PASSWORD);
    ids.admin = (await prisma.user.create({ data: { username: "secfix.admin", displayName: "Admin", role: "ADMIN", passwordHash: hash } })).id;
    ids.user = (
      await prisma.user.create({
        data: { username: "secfix.user", displayName: "User", email: "secfix.user@example.test", passwordHash: hash },
      })
    ).id;
    ids.cat = (await prisma.assetCategory.create({ data: { categoryName: "secfix-cat" } })).id;
    ids.loc = (await prisma.assetLocation.create({ data: { locationName: "secfix-loc" } })).id;
    ids.asset = (
      await prisma.asset.create({
        data: { assetCode: "SECFIX-0001", assetName: "before", categoryId: ids.cat, locationId: ids.loc, verificationCode: "SECFIX-CODE-1" },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.asset.deleteMany({ where: { id: ids.asset } });
    await prisma.assetCategory.deleteMany({ where: { id: ids.cat } });
    await prisma.assetLocation.deleteMany({ where: { id: ids.loc } });
    await prisma.auditLog.deleteMany({ where: { userId: { in: [ids.admin, ids.user] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ids.admin, ids.user] } } });
    await prisma.$disconnect();
  });

  it("needs an e-mail code (not just a session) to turn e-mail OTP off", async () => {
    const account = await import("@/app/(admin)/admin/account/actions");
    await prisma.user.update({ where: { id: ids.user }, data: { emailOtpEnabledAt: new Date() } });
    as(ids.user);

    const bare = await account.disableEmailOtpAction(fd({}));
    expect(bare.ok).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ids.user } })).emailOtpEnabledAt).not.toBeNull();

    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect((await account.sendStepUpCodeAction()).ok).toBe(true);
    const code = String(info.mock.calls.at(-1)?.[0]).match(/: (\d{6})/)![1];
    info.mockRestore();

    expect((await account.disableEmailOtpAction(fd({ code }))).ok).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ids.user } })).emailOtpEnabledAt).toBeNull();
  });

  it("needs the password before showing a new authenticator secret", async () => {
    const account = await import("@/app/(admin)/admin/account/actions");
    as(ids.user);
    const bare = await account.startTotpAction(fd({}));
    expect(bare.ok).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ids.user } })).totpSecret).toBeNull();
    const withPw = await account.startTotpAction(fd({ currentPassword: PASSWORD }));
    expect(withPw.ok).toBe(true);
    await prisma.user.update({ where: { id: ids.user }, data: { totpSecret: null } });
  });

  it("revokes outstanding password links when the e-mail or password changes", async () => {
    const tokens = await import("@/lib/password-token");
    const users = await import("@/app/(admin)/admin/users/actions");
    const account = await import("@/app/(admin)/admin/account/actions");
    const tokenOf = async () => new URL(await tokens.issuePasswordToken(ids.user, "invite")).searchParams.get("token")!;

    // Admin corrects the e-mail: a link already in the old mailbox must die.
    let t = await tokenOf();
    as(ids.admin, "ADMIN");
    const r = await users.updateUser(
      ids.user,
      fd({ displayName: "User", email: "secfix.corrected@example.test", role: "STAFF", isActive: "on" }),
    );
    expect(r.ok).toBe(true);
    expect(await tokens.findPasswordToken(t)).toBeNull();

    // Admin sets a password.
    t = await tokenOf();
    expect((await users.resetPassword(ids.user, fd({ password: PASSWORD, passwordConfirm: PASSWORD }))).ok).toBe(true);
    expect(await tokens.findPasswordToken(t)).toBeNull();

    // Owner changes their own password.
    t = await tokenOf();
    as(ids.user);
    const next = `${PASSWORD} again`;
    const own = await account.changePasswordAction(fd({ currentPassword: PASSWORD, password: next, passwordConfirm: next }));
    expect(own.ok).toBe(true);
    expect(await tokens.findPasswordToken(t)).toBeNull();
  });

  it("rejects an object id in updateAsset before anything is written", async () => {
    const assets = await import("@/app/(admin)/admin/assets/actions");
    as(ids.admin, "ADMIN");
    const audits = () => prisma.auditLog.count({ where: { entityType: "ASSET", entityId: ids.asset } });
    const before = await audits();
    const form = fd({
      assetCode: "SECFIX-0001",
      assetName: "tampered",
      categoryId: ids.cat,
      locationId: ids.loc,
      status: "LOST",
      condition: "GOOD",
    });
    const r = await assets.updateAsset({ equals: ids.asset } as unknown as string, form);
    expect(r.ok).toBe(false);
    const row = await prisma.asset.findUniqueOrThrow({ where: { id: ids.asset } });
    expect(row.assetName).toBe("before");
    expect(row.status).not.toBe("LOST");
    expect(await audits()).toBe(before);
  });
});
