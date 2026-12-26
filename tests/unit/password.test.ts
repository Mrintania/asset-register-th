import { describe, expect, it } from "vitest";
import { passwordScore } from "@/components/ui/PasswordInput";
import { hashPassword, needsRehash, passwordSchema, verifyPassword, verifyPasswordDummy } from "@/lib/password";

describe("Argon2id password hashing", () => {
  it("produces an argon2id PHC string with the pinned parameters", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.startsWith("$argon2id$v=19$m=65536,t=3,p=1$")).toBe(true);
    expect(needsRehash(h)).toBe(false);
  });

  it("verifies right and rejects wrong passwords", async () => {
    const h = await hashPassword("correct horse battery");
    expect(await verifyPassword(h, "correct horse battery")).toBe(true);
    expect(await verifyPassword(h, "correct horse batterY")).toBe(false);
  });

  it("treats a malformed stored hash as a failed login, not an exception", async () => {
    expect(await verifyPassword("not-a-hash", "x")).toBe(false);
    expect(needsRehash("not-a-hash")).toBe(true);
  });

  it("flags weaker hashes for rehash", () => {
    // argon2id m=19456,t=2 (library default) — weaker than pinned params
    const weak = "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc";
    expect(needsRehash(weak)).toBe(true);
  });

  it("dummy verify always resolves false", async () => {
    expect(await verifyPasswordDummy("anything")).toBe(false);
  });

  it("enforces the password policy", () => {
    const schema = passwordSchema(["somchai", "สมชาย ใจดี"]);
    expect(schema.safeParse("short").success).toBe(false);
    expect(schema.safeParse("123456789012").success).toBe(false);
    expect(schema.safeParse("my-somchai-pass-2569").success).toBe(false);
    expect(schema.safeParse("Kh0ng-Dee-Signal#69").success).toBe(true);
  });
});

describe("passwordScore (UI strength meter)", () => {
  it("caps anything under 12 chars at weak", () => {
    expect(passwordScore("")).toBe(0);
    expect(passwordScore("Ab1!xyz")).toBeLessThanOrEqual(1);
  });
  it("rewards length and character variety", () => {
    expect(passwordScore("abcdefghijkl")).toBeLessThan(passwordScore("Abcdef9!ghij"));
    expect(passwordScore("Signal-School#2026xyz")).toBe(4);
  });
});
