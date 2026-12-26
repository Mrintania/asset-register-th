import "server-only";
import { prisma } from "@/lib/db";

// Small on purpose: src/proxy.ts imports it for every page request.
let done = false;

/**
 * True until the first user exists (the setup wizard creates it). The answer
 * can't go back to true, so after that no request pays for the query.
 */
export async function setupNeeded(): Promise<boolean> {
  if (done) return false;
  done = (await prisma.user.findFirst({ select: { id: true } })) !== null;
  return !done;
}
