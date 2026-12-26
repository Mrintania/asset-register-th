// Next.js 16 Proxy (formerly middleware). Three jobs:
//
// 1. Per-request nonce Content-Security-Policy for every HTML page, so
//    script-src no longer needs 'unsafe-inline' (an injected <script> without
//    the nonce won't run). Next reads the nonce from the request's CSP header
//    and stamps it on its own scripts; every page is dynamically rendered
//    (force-dynamic layouts), which nonces require.
// 2. An early bounce for signed-out visitors on /admin. Supplemental only:
//    real authorisation is lib/guard.ts in every admin page (requireUser) and
//    Server Action (assertUser).
// 3. Until the first user exists, every page leads to the setup wizard.
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { setupNeeded } from "@/lib/setup-state";

const isDev = process.env.NODE_ENV === "development";
// Only when the site itself is HTTPS (production); a local http:// run would
// otherwise have its own assets upgraded to https:// and fail to load.
const httpsSite = (process.env.AUTH_URL ?? "").startsWith("https://");

function csp(nonce: string): string {
  return [
    "default-src 'self'",
    // No 'strict-dynamic': Cloudflare's analytics beacon is injected without a
    // nonce and must stay allowed by host. Same-origin chunks load via 'self'.
    `script-src 'self' 'nonce-${nonce}' https://static.cloudflareinsights.com${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (React style={…}, react-bootstrap) need this; a
    // nonce here would disable 'unsafe-inline', so styles stay as they were.
    "style-src 'self' 'unsafe-inline'",
    // blob:/data: → camera/file previews before upload.
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://cloudflareinsights.com",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(httpsSite ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

function withCsp(req: NextRequest, redirectTo?: URL): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = csp(nonce);
  const res = redirectTo
    ? NextResponse.redirect(redirectTo)
    : NextResponse.next({
        request: { headers: new Headers([...req.headers, ["content-security-policy", policy], ["x-nonce", nonce]]) },
      });
  res.headers.set("Content-Security-Policy", policy);
  return res;
}

// auth()'s overloads type the wrapper as a route handler; at runtime it is
// the documented (req, event) proxy signature.
const adminProxy = auth((req) =>
  req.auth?.user ? withCsp(req) : withCsp(req, new URL("/login", req.nextUrl.origin)),
) as unknown as (req: NextRequest, ev: NextFetchEvent) => Promise<Response>;

export default async function proxy(req: NextRequest, ev: NextFetchEvent) {
  // Database down: let the page through, it reports the problem itself.
  if (req.nextUrl.pathname !== "/setup" && (await setupNeeded().catch(() => false))) {
    return withCsp(req, new URL("/setup", req.nextUrl.origin));
  }
  if (req.nextUrl.pathname.startsWith("/admin")) return adminProxy(req, ev);
  return withCsp(req);
}

export const config = {
  // Every page request, prefetches included (a prefetched document must not
  // arrive without its CSP); not API routes, build assets or files in public/.
  matcher: ["/((?!api/|_next/static|_next/image|fonts/|logo\\.png|icon\\.png|apple-icon\\.png|favicon\\.ico).*)"],
};
