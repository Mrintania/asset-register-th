import "server-only";
import { headers } from "next/headers";

// Client IP. Trustworthy ONLY behind a proxy that overwrites X-Real-IP with the
// visitor's address (the shipped Caddy does, src/lib/web-address.ts), which is
// what TRUST_PROXY_IP_HEADER=true states.
// Locally it stays false and we record nothing rather than a spoofable value.
export function ipFromHeaders(h: Headers): string | null {
  if (process.env.TRUST_PROXY_IP_HEADER !== "true") return null;
  const raw = h.get("x-real-ip") ?? h.get("cf-connecting-ip");
  if (!raw) return null;
  const ip = raw.trim();
  return /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null;
}

export function uaFromHeaders(h: Headers): string | null {
  const ua = h.get("user-agent");
  return ua ? ua.slice(0, 255) : null;
}

export async function requestContext(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  return { ip: ipFromHeaders(h), userAgent: uaFromHeaders(h) };
}
