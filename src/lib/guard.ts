import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can, type Capability } from "@/lib/rbac";
import { logAudit, type Actor } from "@/lib/audit";
import { touchSession } from "@/lib/session";

export interface CurrentUser extends Actor {
  id: string;
  username: string;
  role: Role;
  /** SECTION users: the only section whose assets they may see (lib/scope.ts). */
  sectionId: string | null;
  sectionName: string | null;
  /** Server-side session row this request is authenticated by. */
  sessionId: string;
}

// The JWT only proves who signed in. Role, section and isActive are re-read
// from the DB on every request, so disabling a user or changing their role or
// section takes effect on their next request rather than when the session token expires. A token whose
// sessionVersion is older than the DB's (password reset, deactivation) is dead,
// and so is one whose UserSession row was deleted (logout, "sign out
// everywhere") or has expired — revocation takes effect immediately.
//
// cache(): layout + page + nested components of ONE request share a single
// JWT decode and DB lookup instead of repeating them per call.
const loadUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  const sid = session?.user?.sid;
  if (!id || !sid) return null; // includes tokens issued before server-side sessions existed
  const s = await prisma.userSession.findUnique({
    where: { id: sid },
    select: {
      id: true,
      userId: true,
      remember: true,
      lastSeenAt: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          username: true,
          displayName: true,
          role: true,
          isActive: true,
          sessionVersion: true,
          sectionId: true,
          section: { select: { locationName: true } },
        },
      },
    },
  });
  if (!s || s.userId !== id || s.expiresAt <= new Date()) return null;
  const u = s.user;
  if (!u.isActive || u.sessionVersion !== session.user.sessionVersion) return null;
  touchSession(s);
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    sectionId: u.sectionId,
    sectionName: u.section?.locationName ?? null,
    sessionId: s.id,
  };
});

/** Signed-in users probing for capabilities they lack are worth an alert trail. */
function logDenied(user: CurrentUser, cap: Capability) {
  return logAudit({ action: "ปฏิเสธการเข้าถึง", entityType: "SECURITY", detail: { capability: cap, role: user.role }, actor: user });
}

/** For Server Components: redirect to /login or /admin/forbidden. */
export async function requireUser(cap: Capability = "asset:read"): Promise<CurrentUser> {
  const user = await loadUser();
  if (!user) redirect("/login");
  if (!can(user.role, cap)) {
    await logDenied(user, cap);
    redirect("/admin/forbidden");
  }
  return user;
}

export class ForbiddenError extends Error {
  constructor(message = "ไม่มีสิทธิ์ดำเนินการ") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/** For Server Actions / Route Handlers: throws instead of redirecting. */
export async function assertUser(cap: Capability): Promise<CurrentUser> {
  const user = await loadUser();
  if (!user) throw new ForbiddenError("กรุณาเข้าสู่ระบบ");
  if (!can(user.role, cap)) {
    await logDenied(user, cap);
    throw new ForbiddenError();
  }
  return user;
}

/** Non-throwing lookup (e.g. public pages that show a "back to admin" link). */
export function currentUser(): Promise<CurrentUser | null> {
  return loadUser();
}
