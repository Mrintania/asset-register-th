// What a scanned QR may contain. Pure — safe in client components.
//
// Our labels encode `${BASE_URL}/verify/<code>` (src/app/api/qr/[code]). A
// scan only ever yields a verification code that the caller then looks up on
// THIS site; the scanned URL itself is never followed, so a planted QR can't
// send anyone to another site.

/** Same alphabet/shape as newVerificationCode(): "K7Q2-M9TX-4P". */
export const VERIFICATION_CODE_RE = /^[2-9A-HJ-NP-TV-Z]{4}-[2-9A-HJ-NP-TV-Z]{4}-[2-9A-HJ-NP-TV-Z]{2}$/;

/** Verification code from a scanned label (URL or bare code), or null if it isn't one of ours. */
export function codeFromQr(text: string): string | null {
  const t = text.trim();
  if (t.length > 512) return null;
  let candidate = t;
  if (/^https?:\/\//i.test(t)) {
    try {
      const m = new URL(t).pathname.match(/^\/verify\/([^/]+)\/?$/);
      if (!m) return null;
      candidate = decodeURIComponent(m[1]);
    } catch {
      return null;
    }
  }
  const code = candidate.toUpperCase();
  return VERIFICATION_CODE_RE.test(code) ? code : null;
}
