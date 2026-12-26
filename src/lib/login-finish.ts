import "server-only";
import { signIn } from "@/lib/auth";
import { clearChallengeCookie } from "@/lib/login";

/**
 * Redeem a finished challenge for a session cookie. Works in Server Actions
 * and Route Handlers (Auth.js sets the cookie through next/headers).
 */
export async function finishLogin(token: string): Promise<void> {
  await signIn("credentials", { ticket: token, redirect: false });
  await clearChallengeCookie();
}
