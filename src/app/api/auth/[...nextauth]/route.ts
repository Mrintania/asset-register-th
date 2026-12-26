// Auth.js's HTTP endpoints are not used by this app: sign-in, sign-out and
// session reads all run in-process (Server Action → signIn() → Auth(), proxy
// and guard → auth()). Leaving them reachable would let anyone POST straight
// to /api/auth/callback/credentials and skip loginAction's rate limits and
// friendly lockout handling, so every request here is answered 404.
const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export const GET = notFound;
export const POST = notFound;
