import { describe, expect, it } from "vitest";
import { can } from "@/lib/rbac";
import { sniffImage, STORED_NAME_RE } from "@/lib/storage";
import { thaiBahtText } from "@/lib/thai-baht-text";
import { newVerificationCode, normaliseVerificationCode } from "@/lib/verification";
import { thaiHyphenation } from "@/lib/pdf/thai-break";
import { currentFiscalYearBE } from "@/lib/thai-date";
import { codeFromQr, VERIFICATION_CODE_RE } from "@/lib/qr-code";

describe("RBAC matrix", () => {
  it("AUDITOR reads only", () => {
    expect(can("AUDITOR", "asset:read")).toBe(true);
    expect(can("AUDITOR", "asset:write")).toBe(false);
  });
  it("STAFF writes assets but cannot manage users/settings/demo", () => {
    expect(can("STAFF", "asset:write")).toBe(true);
    expect(can("STAFF", "master:write")).toBe(true);
    for (const c of ["user:manage", "settings:write", "demo:manage", "audit:read", "asset:delete"] as const)
      expect(can("STAFF", c)).toBe(false);
  });
  it("ADMIN can do everything; nobody without a role can do anything", () => {
    expect(can("ADMIN", "demo:manage")).toBe(true);
    expect(can(null, "asset:read")).toBe(false);
  });
});

describe("image magic bytes", () => {
  const pad = (b: number[]) => Uint8Array.from([...b, ...new Array(16).fill(0)]);
  it("accepts JPEG/PNG/WEBP signatures", () => {
    expect(sniffImage(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(sniffImage(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(sniffImage(pad([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("webp");
  });
  it("rejects scripts, executables, SVG and GIF renamed as .jpg", () => {
    expect(sniffImage(new TextEncoder().encode("<?php system($_GET['c']); ?>"))).toBeNull();
    expect(sniffImage(pad([0x4d, 0x5a, 0x90, 0x00]))).toBeNull(); // MZ (PE)
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffImage(pad([0x47, 0x49, 0x46, 0x38]))).toBeNull();
  });
  it("stored-name pattern blocks traversal", () => {
    expect(STORED_NAME_RE.test("ASSET_7440-001_1759800000000_a1b2c3.jpg")).toBe(true);
    expect(STORED_NAME_RE.test("ASSET_x_1759800000000_a1b2c3_thumb.jpg")).toBe(true);
    expect(STORED_NAME_RE.test("../.env")).toBe(false);
    expect(STORED_NAME_RE.test("ASSET_../../x_1759800000000_a1b2c3.jpg")).toBe(false);
  });
});

describe("Thai baht text", () => {
  it.each([
    [0, "ศูนย์บาทถ้วน"],
    [21, "ยี่สิบเอ็ดบาทถ้วน"],
    [101, "หนึ่งร้อยเอ็ดบาทถ้วน"],
    [297400, "สองแสนเก้าหมื่นเจ็ดพันสี่ร้อยบาทถ้วน"],
    [1000001, "หนึ่งล้านเอ็ดบาทถ้วน"],
    [11_000_000, "สิบเอ็ดล้านบาทถ้วน"],
    [1250.5, "หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์"],
    [0.25, "ยี่สิบห้าสตางค์"],
  ])("%d → %s", (n, text) => expect(thaiBahtText(n)).toBe(text));
});

describe("verification code", () => {
  it("is 10 unambiguous symbols in XXXX-XXXX-XX form", () => {
    for (let i = 0; i < 200; i++) expect(newVerificationCode()).toMatch(/^[2-9A-HJ-NP-TV-Z]{4}-[2-9A-HJ-NP-TV-Z]{4}-[2-9A-HJ-NP-TV-Z]{2}$/);
  });
  it("normalises user input", () => {
    expect(normaliseVerificationCode(" k7q2 m9tx 4p ")).toBe("K7Q2-M9TX-4P");
  });
});

describe("PDF Thai line breaking", () => {
  it("splits Thai words with zero-width glue and never hyphen points", () => {
    const parts = thaiHyphenation("เครื่องคอมพิวเตอร์ตั้งโต๊ะ");
    expect(parts.join("")).toBe("เครื่องคอมพิวเตอร์ตั้งโต๊ะ");
    expect(parts.filter((p) => p === "").length).toBeGreaterThan(1);
    expect(parts.at(-1)).toBe("");
  });
  it("leaves Latin words whole", () => {
    expect(thaiHyphenation("OptiPlex")).toEqual(["OptiPlex", ""]);
  });
});

describe("fiscal year", () => {
  it("rolls over on 1 October (Asia/Bangkok)", () => {
    expect(currentFiscalYearBE(new Date("2026-09-30T10:00:00+07:00"))).toBe(2569);
    expect(currentFiscalYearBE(new Date("2026-10-01T00:30:00+07:00"))).toBe(2570);
  });
});

describe("codeFromQr", () => {
  it("accepts our label URLs and bare codes, normalising case", () => {
    expect(codeFromQr("https://assets.example.go.th/verify/K7Q2-M9TX-4P")).toBe("K7Q2-M9TX-4P");
    expect(codeFromQr("http://localhost:3000/verify/k7q2-m9tx-4p/")).toBe("K7Q2-M9TX-4P");
    expect(codeFromQr("  K7Q2-M9TX-4P ")).toBe("K7Q2-M9TX-4P");
  });
  it("rejects anything that isn't one of our verification codes", () => {
    for (const t of [
      "https://evil.example/login",
      "https://evil.example/verify/../../admin",
      "https://x.test/verify/K7Q2-M9TX-4P/extra",
      "javascript:alert(1)",
      "K7Q2-M9TX-40", // 0 is not in the alphabet
      "DEMO-0001/2567",
      "",
      "A".repeat(600),
    ])
      expect(codeFromQr(t)).toBeNull();
  });
});

it("every generated verification code is scannable", () => {
  for (let i = 0; i < 200; i++) expect(newVerificationCode()).toMatch(VERIFICATION_CODE_RE);
});

describe("parseId (Server Action id arguments)", () => {
  it("accepts a cuid-style id and rejects anything that isn't a plain id string", async () => {
    const { parseId } = await import("@/lib/ids");
    expect(parseId("cm1abc_DEF-9")).toBe("cm1abc_DEF-9");
    for (const bad of [{ equals: "x" }, { not: "" }, ["x"], undefined, null, 1, "", "a b", "x".repeat(65), "../x"])
      expect(() => parseId(bad)).toThrow();
  });
});
