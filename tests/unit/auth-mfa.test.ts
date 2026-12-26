import { beforeAll, describe, expect, it, vi } from "vitest";
import { base32Decode, base32Encode, newTotpSecret, otpauthUri, totpAt, verifyTotp } from "@/lib/totp";
import { decryptField, encryptField, numericCode, resetFieldKey, sameHex, sha256Hex } from "@/lib/crypto";
import { checkClaims, decodeState, encodeState, googleConfigured, newOAuthState, parseIdToken } from "@/lib/google";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret-for-unit-tests-only-0123456789";
  process.env.GOOGLE_CLIENT_ID = "client-123.apps.googleusercontent.com";
  process.env.GOOGLE_ALLOWED_DOMAIN = "example.go.th";
  resetFieldKey();
});

describe("TOTP (RFC 6238)", () => {
  // RFC 6238 Appendix B, SHA-1 seed "12345678901234567890", truncated to 6 digits.
  const seed = base32Encode(Buffer.from("12345678901234567890"));
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("t=%i → %s", (t, code) => {
    expect(totpAt(seed, Math.floor(t / 30))).toBe(code);
  });

  it("base32 round-trips", () => {
    const b = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 9]);
    expect(base32Decode(base32Encode(b))).toEqual(b);
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });

  it("accepts ±1 step and refuses replays", () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30_000);
    const code = totpAt(seed, step - 1);
    expect(verifyTotp(seed, code, null, now)).toBe(step - 1);
    expect(verifyTotp(seed, code, step - 1, now)).toBeNull();
    expect(verifyTotp(seed, totpAt(seed, step - 2), null, now)).toBeNull();
    expect(verifyTotp(seed, "12345", null, now)).toBeNull();
  });

  it("builds an otpauth URI", () => {
    expect(otpauthUri("ABC", "somchai", "edu")).toBe(
      "otpauth://totp/edu%3Asomchai?secret=ABC&issuer=edu&algorithm=SHA1&digits=6&period=30",
    );
  });
});

describe("field encryption", () => {
  it("round-trips and rejects tampering / another key", () => {
    const c = encryptField("JBSWY3DPEHPK3PXP");
    expect(c.startsWith("v1.")).toBe(true);
    expect(decryptField(c)).toBe("JBSWY3DPEHPK3PXP");
    const parts = c.split(".");
    parts[3] = Buffer.from("x").toString("base64url");
    expect(decryptField(parts.join("."))).toBeNull();
    process.env.AUTH_SECRET = "another-secret-another-secret-another!!";
    resetFieldKey();
    expect(decryptField(c)).toBeNull();
    process.env.AUTH_SECRET = "test-secret-for-unit-tests-only-0123456789";
    resetFieldKey();
  });

  it("makes 6-digit codes and compares digests in constant time", () => {
    for (let i = 0; i < 50; i++) expect(numericCode()).toMatch(/^\d{6}$/);
    expect(sameHex(sha256Hex("a"), sha256Hex("a"))).toBe(true);
    expect(sameHex(sha256Hex("a"), sha256Hex("b"))).toBe(false);
    expect(sameHex("", "")).toBe(false);
  });
});

describe("Google sign-in claims", () => {
  const base = {
    iss: "https://accounts.google.com",
    aud: "client-123.apps.googleusercontent.com",
    exp: Math.floor(Date.now() / 1000) + 300,
    nonce: "n1",
    email: "Somchai.J@example.go.th",
    email_verified: true,
    hd: "example.go.th",
  };

  it("accepts a verified account of the allowed Workspace domain", () => {
    expect(checkClaims(base, "n1")).toEqual({ ok: true, email: "somchai.j@example.go.th", name: null });
  });

  it.each([
    [{ hd: undefined, email: "x@gmail.com" }, "wrong_domain"],
    [{ hd: "evil.com", email: "x@example.go.th" }, "wrong_domain"],
    [{ email: "x@example.go.th.evil.com" }, "wrong_domain"],
    [{ email_verified: false }, "unverified"],
    [{ aud: "someone-else" }, "bad_token"],
    [{ iss: "https://evil.example" }, "bad_token"],
    [{ exp: 1000 }, "bad_token"],
    [{ nonce: "other" }, "bad_token"],
  ])("rejects %o", (patch, reason) => {
    expect(checkClaims({ ...base, ...patch }, "n1")).toEqual({ ok: false, reason });
  });

  it("parses an id_token payload and round-trips OAuth state", () => {
    const tok = `x.${Buffer.from(JSON.stringify(base)).toString("base64url")}.y`;
    expect(parseIdToken(tok)?.email).toBe(base.email);
    expect(parseIdToken("garbage")).toBeNull();
    const s = newOAuthState(false);
    expect(decodeState(encodeState(s))).toEqual(s);
    expect(decodeState(undefined)).toBeNull();
  });
});

describe("Google sign-in without a configured domain", () => {
  it("is off, and no account passes", () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    expect(googleConfigured()).toBe(true);
    vi.stubEnv("GOOGLE_ALLOWED_DOMAIN", "");
    expect(googleConfigured()).toBe(false);
    const claims = { iss: "https://accounts.google.com", aud: "id", exp: Date.now() / 1000 + 60, nonce: "n", email: "x@gmail.com", email_verified: true };
    expect(checkClaims(claims, "n")).toEqual({ ok: false, reason: "wrong_domain" });
    vi.unstubAllEnvs();
  });
});
