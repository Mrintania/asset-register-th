// Role → capability matrix. Pure — safe in client components
// for hiding UI; enforcement happens server-side via lib/guard.ts.
import type { Role } from "@prisma/client";

export type Capability =
  | "asset:read" // staff view (all fields), dashboard, reports — limited to the user's scope (lib/scope.ts)
  | "asset:write" // CRUD assets, images, movements, maintenance — within scope
  | "master:read" // category and section pages (they show figures across every section)
  | "master:write" // categories, sections
  | "asset:delete" // soft delete
  | "settings:write"
  | "demo:manage"
  | "user:manage" // users, roles, and which users look after which section
  | "audit:read"
  | "backup:manage"; // create/download/upload/restore backups

const MATRIX: Record<Role, readonly Capability[]> = {
  AUDITOR: ["asset:read", "master:read"],
  STAFF: ["asset:read", "asset:write", "master:read", "master:write"],
  SECTION: ["asset:read", "asset:write"],
  ADMIN: [
    "asset:read",
    "asset:write",
    "master:read",
    "master:write",
    "asset:delete",
    "settings:write",
    "demo:manage",
    "user:manage",
    "audit:read",
    "backup:manage",
  ],
};

// Roles that see the whole register. Deny by default: any role not listed here
// (today SECTION, and any role added later) is limited to its own section.
const UNSCOPED: readonly Role[] = ["ADMIN", "STAFF", "AUDITOR"];

export function can(role: Role | undefined | null, cap: Capability): boolean {
  return !!role && MATRIX[role].includes(cap);
}

/** True when the role only sees the assets of the user's own section. */
export function isSectionScoped(role: Role): boolean {
  return !UNSCOPED.includes(role);
}
