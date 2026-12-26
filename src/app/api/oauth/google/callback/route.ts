import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { decodeState, exchangeCode, GOOGLE_STATE_COOKIE, googleConfigured } from "@/lib/google";
import { findUserByEmail, startLogin } from "@/lib/login";
import { finishLogin } from "@/lib/login-finish";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { requestContext } from "@/lib/request-context";
import { siteUrl } from "@/lib/mail";

export const dynamic = "force-dynamic";

function go(path: string): NextResponse {
  const res = NextResponse.redirect(`${siteUrl()}${path}`);
  res.cookies.set(GOOGLE_STATE_COOKIE, "", { path: "/api/oauth/google", maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

const failed = async (reason: string, detail: Record<string, unknown> = {}) => {
  await logAudit({ action: "เข้าสู่ระบบไม่สำเร็จ", entityType: "AUTH", detail: { method: "google", reason, ...detail }, actor: null });
  return go(`/login?error=${reason === "not_registered" || reason === "wrong_domain" ? reason : "google_failed"}`);
};

export async function GET(req: NextRequest) {
  if (!googleConfigured()) return go("/login?error=google_disabled");
  const { ip } = await requestContext();
  if (!rateLimit(`login:google:${ip ?? "local"}`, 20, 15 * 60_000).ok) return go("/login?error=rate_limited");

  const p = req.nextUrl.searchParams;
  // The user pressed "cancel" on Google's page.
  if (p.get("error")) return go("/login");
  const s = decodeState((await cookies()).get(GOOGLE_STATE_COOKIE)?.value);
  const code = p.get("code");
  if (!s || !code || p.get("state") !== s.state) return failed("bad_state");

  const r = await exchangeCode(code, s);
  if (!r.ok) return failed(r.reason);

  const user = await findUserByEmail(r.email);
  if (!user || !user.isActive) return failed("not_registered", { email: r.email, userId: user?.id ?? null });

  const { token, mfaRequired } = await startLogin(user, "google", s.remember);
  if (mfaRequired) return go("/login/mfa");
  await finishLogin(token);
  return go("/admin");
}
