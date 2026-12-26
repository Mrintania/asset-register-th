// Row-level scope for section officers (lib/scope.ts) and the role matrix.
import { describe, expect, it } from "vitest";
import { can, isSectionScoped } from "@/lib/rbac";
import { assetScope, PUBLIC_ASSET, sectionScope, viewerAssetScope } from "@/lib/scope";
import { allowedActions } from "@/lib/movements";
import { hasUsablePassword, NO_PASSWORD } from "@/lib/password";

describe("role matrix", () => {
  it("section officers manage assets but never master data, users, deletes or audit", () => {
    expect(can("SECTION", "asset:read")).toBe(true);
    expect(can("SECTION", "asset:write")).toBe(true);
    for (const cap of ["master:read", "master:write", "asset:delete", "user:manage", "settings:write", "demo:manage", "audit:read"] as const)
      expect(can("SECTION", cap)).toBe(false);
  });
  it("only ADMIN may assign users to sections", () => {
    expect(can("ADMIN", "user:manage")).toBe(true);
    expect(can("STAFF", "user:manage")).toBe(false);
    expect(can("STAFF", "master:write")).toBe(true);
  });
  it("scopes every role except the whole-register ones", () => {
    expect(isSectionScoped("SECTION")).toBe(true);
    for (const r of ["ADMIN", "STAFF", "AUDITOR"] as const) expect(isSectionScoped(r)).toBe(false);
  });
});

describe("asset scope", () => {
  it("limits a section officer to their own section", () => {
    expect(assetScope({ role: "SECTION", sectionId: "s1" })).toEqual({ locationId: "s1" });
    expect(sectionScope({ role: "SECTION", sectionId: "s1" })).toEqual({ id: "s1" });
  });
  it("a section officer with no section matches nothing", () => {
    expect(assetScope({ role: "SECTION", sectionId: null })).toEqual({ locationId: { in: [] } });
    expect(sectionScope({ role: "SECTION", sectionId: null })).toEqual({ id: { in: [] } });
  });
  it("whole-register roles are not filtered, even if a stale sectionId is present", () => {
    expect(assetScope({ role: "STAFF", sectionId: "s1" })).toEqual({});
    expect(sectionScope({ role: "AUDITOR", sectionId: null })).toEqual({});
  });
  const open = { publicPortal: "true" };
  it("closed portal: anonymous sees nothing, staff keep their own scope", () => {
    const closed = { publicPortal: "false" };
    const nothing = { id: { in: [] } };
    expect(viewerAssetScope(null, closed)).toEqual(nothing);
    expect(viewerAssetScope({ role: "ADMIN", sectionId: null }, closed)).toEqual({});
    expect(viewerAssetScope({ role: "SECTION", sectionId: "s1" }, closed)).toEqual({ OR: [nothing, { locationId: "s1" }] });
  });
  it("public pages: anonymous → public only; section officer → public or own section", () => {
    expect(viewerAssetScope(null, open)).toEqual(PUBLIC_ASSET);
    expect(viewerAssetScope({ role: "ADMIN", sectionId: null }, open)).toEqual({});
    expect(viewerAssetScope({ role: "SECTION", sectionId: "s1" }, open)).toEqual({ OR: [PUBLIC_ASSET, { locationId: "s1" }] });
  });
});

describe("movement rules for section officers", () => {
  it("never offers TRANSFER to a section officer", () => {
    expect(allowedActions("ACTIVE", { role: "SECTION", sectionId: "s1" })).not.toContain("TRANSFER");
    expect(allowedActions("ACTIVE", { role: "STAFF", sectionId: null })).toContain("TRANSFER");
  });
});

describe("accounts without a password", () => {
  it("the NO_PASSWORD marker is never a usable hash", () => {
    expect(hasUsablePassword(NO_PASSWORD)).toBe(false);
    expect(hasUsablePassword("")).toBe(false);
    expect(hasUsablePassword("$argon2id$v=19$m=65536,t=3,p=1$abc$def")).toBe(true);
  });
});
