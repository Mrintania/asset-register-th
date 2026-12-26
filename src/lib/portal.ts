import "server-only";
import { redirect } from "next/navigation";
import { currentUser, type CurrentUser } from "@/lib/guard";
import { flag, getSettings } from "@/lib/settings";

/**
 * Public pages call this first. With the portal closed, visitors are sent to
 * sign in and staff to `staffPath` (null = staff may stay: the page itself
 * filters by viewerAssetScope()). The data queries enforce the same rule.
 */
export async function requirePortal(staffPath: string | null): Promise<CurrentUser | null> {
  const [s, user] = await Promise.all([getSettings(), currentUser()]);
  if (!flag(s.publicPortal)) {
    if (!user) redirect("/login");
    if (staffPath) redirect(staffPath);
  }
  return user;
}
