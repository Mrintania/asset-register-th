import "server-only";
import { prisma } from "@/lib/db";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { siteUrl } from "@/lib/mail";

// Single-use links that let a user set a password without knowing the old
// one. Only the SHA-256 of the token is stored; the link carries the token.

export type TokenPurpose = "reset" | "invite";

export const RESET_MINUTES = 30;
export const INVITE_HOURS = 72;

/** Issue a new link; any older unused link of the same user is revoked. */
export async function issuePasswordToken(userId: string, purpose: TokenPurpose): Promise<string> {
  return (await issuePasswordTokens([userId], purpose, purpose === "reset" ? RESET_MINUTES * 60_000 : INVITE_HOURS * 3600_000)).get(userId)!;
}

/**
 * Links an administrator hands over: they get the longer lifetime even for a
 * reset, because passing them on by hand takes time. User id → link.
 */
export async function issueHandoverLinks(users: { id: string; hasPassword: boolean }[]): Promise<Map<string, string>> {
  const [reset, invite] = [true, false].map((has) => users.filter((u) => u.hasPassword === has).map((u) => u.id));
  const ttl = INVITE_HOURS * 3600_000;
  return new Map([...(await issuePasswordTokens(reset, "reset", ttl)), ...(await issuePasswordTokens(invite, "invite", ttl))]);
}

async function issuePasswordTokens(userIds: string[], purpose: TokenPurpose, ttl: number): Promise<Map<string, string>> {
  if (!userIds.length) return new Map();
  const tokens = userIds.map((userId) => ({ userId, token: randomToken() }));
  const now = new Date();
  await prisma.$transaction([
    // Housekeeping + revoke: one live link per user at a time.
    prisma.passwordToken.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { expiresAt: { lt: now } }] } }),
    prisma.passwordToken.createMany({
      data: tokens.map(({ userId, token }) => ({ userId, purpose, tokenHash: sha256Hex(token), expiresAt: new Date(now.getTime() + ttl) })),
    }),
  ]);
  return new Map(tokens.map(({ userId, token }) => [userId, `${siteUrl()}/reset-password?token=${encodeURIComponent(token)}`]));
}

/** The live token row with its user, or null (unknown, used, expired, inactive). */
export async function findPasswordToken(token: string) {
  if (!token || token.length > 128) return null;
  const row = await prisma.passwordToken.findUnique({
    where: { tokenHash: sha256Hex(token) },
    select: {
      id: true,
      purpose: true,
      expiresAt: true,
      usedAt: true,
      user: { select: { id: true, username: true, displayName: true, isActive: true, email: true } },
    },
  });
  if (!row || row.usedAt || row.expiresAt <= new Date() || !row.user.isActive) return null;
  return row;
}

/** Atomically mark used; false if another request got there first. */
export async function consumePasswordToken(id: string): Promise<boolean> {
  const { count } = await prisma.passwordToken.updateMany({
    where: { id, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  return count === 1;
}
