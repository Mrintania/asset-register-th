import { NextResponse, type NextRequest } from "next/server";
import { authorizationUrl, encodeState, GOOGLE_STATE_COOKIE, GOOGLE_STATE_MAX_AGE, googleConfigured, newOAuthState } from "@/lib/google";
import { siteUrl } from "@/lib/mail";

export const dynamic = "force-dynamic";

/** "เข้าสู่ระบบด้วย Google": remember PKCE/state/nonce in a cookie, go to Google. */
export function GET(req: NextRequest) {
  if (!googleConfigured()) return NextResponse.redirect(`${siteUrl()}/login?error=google_disabled`);
  const s = newOAuthState(req.nextUrl.searchParams.get("remember") !== "0");
  const res = NextResponse.redirect(authorizationUrl(s));
  res.cookies.set(GOOGLE_STATE_COOKIE, encodeState(s), {
    httpOnly: true,
    secure: siteUrl().startsWith("https://"),
    // lax: the cookie must come back on Google's top-level redirect to /callback.
    sameSite: "lax",
    path: "/api/oauth/google",
    maxAge: GOOGLE_STATE_MAX_AGE,
  });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
