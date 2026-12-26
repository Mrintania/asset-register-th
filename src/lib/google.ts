import "server-only";
import { createHash } from "node:crypto";
import { randomToken } from "@/lib/crypto";
import { siteUrl } from "@/lib/mail";

// "Sign in with Google" as plain OpenID Connect (authorization code + PKCE).
// It only proves who the person is; it never creates accounts. The verified
// e-mail must be on GOOGLE_ALLOWED_DOMAIN and belong to an active user an
// admin already created — then the normal challenge/MFA flow takes over.
//
// The id_token comes straight from Google's token endpoint over TLS, so per
// OIDC Core §3.1.3.7 its signature need not be re-checked; its claims are.

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export const GOOGLE_STATE_COOKIE = "edu-google-oauth";
export const GOOGLE_STATE_MAX_AGE = 10 * 60;

export function googleConfigured(): boolean {
  // Without a domain nobody could pass checkClaims(), so don't offer the button.
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && allowedDomain());
}

export function allowedDomain(): string {
  return (process.env.GOOGLE_ALLOWED_DOMAIN ?? "").trim().toLowerCase();
}

export const redirectUri = () => `${siteUrl()}/api/oauth/google/callback`;

const b64url = (b: Buffer) => b.toString("base64url");

export interface OAuthState {
  state: string;
  verifier: string;
  nonce: string;
  remember: boolean;
}

export function newOAuthState(remember: boolean): OAuthState {
  return { state: randomToken(24), verifier: randomToken(48), nonce: randomToken(24), remember };
}

export const encodeState = (s: OAuthState) => [s.state, s.verifier, s.nonce, s.remember ? "1" : "0"].join(".");

export function decodeState(v: string | undefined): OAuthState | null {
  const [state, verifier, nonce, remember] = (v ?? "").split(".");
  if (!state || !verifier || !nonce) return null;
  return { state, verifier, nonce, remember: remember !== "0" };
}

export function authorizationUrl(s: OAuthState): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state: s.state,
    nonce: s.nonce,
    code_challenge: b64url(createHash("sha256").update(s.verifier).digest()),
    code_challenge_method: "S256",
    // Hint only (shows the Workspace account picker); enforced below on hd/email.
    hd: allowedDomain(),
    prompt: "select_account",
  });
  return `${AUTH_ENDPOINT}?${q}`;
}

export type GoogleResult =
  | { ok: true; email: string; name: string | null }
  | { ok: false; reason: "exchange_failed" | "bad_token" | "wrong_domain" | "unverified" };

interface IdClaims {
  iss?: string;
  aud?: string;
  exp?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean | string;
  hd?: string;
  name?: string;
}

/** Exchange the code and validate the identity it proves. */
export async function exchangeCode(code: string, s: OAuthState): Promise<GoogleResult> {
  let idToken: string | undefined;
  try {
    const res = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri(),
        grant_type: "authorization_code",
        code_verifier: s.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, reason: "exchange_failed" };
    idToken = ((await res.json()) as { id_token?: string }).id_token;
  } catch {
    return { ok: false, reason: "exchange_failed" };
  }
  const claims = parseIdToken(idToken);
  if (!claims) return { ok: false, reason: "bad_token" };
  return checkClaims(claims, s.nonce);
}

export function parseIdToken(idToken: string | undefined): IdClaims | null {
  const payload = idToken?.split(".")[1];
  if (!payload) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as IdClaims;
  } catch {
    return null;
  }
}

export function checkClaims(c: IdClaims, nonce: string, now = Date.now()): GoogleResult {
  if (!c.iss || !ISSUERS.has(c.iss) || c.aud !== process.env.GOOGLE_CLIENT_ID) return { ok: false, reason: "bad_token" };
  if (!c.exp || c.exp * 1000 < now - 60_000 || c.nonce !== nonce) return { ok: false, reason: "bad_token" };
  if (c.email_verified !== true && c.email_verified !== "true") return { ok: false, reason: "unverified" };
  const email = (c.email ?? "").toLowerCase();
  const domain = allowedDomain();
  if (!domain) return { ok: false, reason: "wrong_domain" };
  // hd is only present for Workspace accounts — a personal Gmail can't pass.
  if ((c.hd ?? "").toLowerCase() !== domain || !email.endsWith(`@${domain}`)) return { ok: false, reason: "wrong_domain" };
  return { ok: true, email, name: c.name ?? null };
}
