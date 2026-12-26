import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addressOrigin, parseAddress, readAddress, renderCaddyfile, saveAddress } from "@/lib/web-address";

afterEach(() => {
  delete process.env.PUBLIC_HTTP_PORT;
  delete process.env.PUBLIC_HTTPS_PORT;
  delete process.env.WEB_CONFIG_DIR;
});

describe("web address", () => {
  it("accepts what people type", () => {
    expect(parseAddress("domain", " https://Asset.Example.go.th/ ")).toEqual({ mode: "domain", host: "asset.example.go.th" });
    expect(parseAddress("domain", "ครุภัณฑ์.ไทย").host).toMatch(/^xn--[a-z0-9-]+\.xn--[a-z0-9-]+$/);
    expect(parseAddress("lan-http", "192.168.1.10").host).toBe("192.168.1.10");
    expect(parseAddress("lan-https", "asset-server").host).toBe("asset-server");
  });

  it("refuses anything that could change the Caddyfile or the shell environment", () => {
    const bad = ["", "a b", "a.b {", "a.b\nrespond", "x'; id #.com", "$(id).com", "a.com,b.com", "*.a.com", "{$HOME}.com", "-a.com", "a..com", "999.1.1.1", "1.2.3", "a.com:80", "a.com/x"];
    for (const mode of ["domain", "lan-https", "lan-http", "proxy"]) for (const host of bad) expect(() => parseAddress(mode, host), `${mode} ${host}`).toThrow();
    for (const host of ["192.168.1.10", "localhost"]) for (const mode of ["domain", "proxy"]) expect(() => parseAddress(mode, host)).toThrow();
    for (const mode of ["", null, "x", "constructor"]) expect(() => parseAddress(mode, "a.com")).toThrow();
  });

  it("includes the port only where people must type it", () => {
    process.env.PUBLIC_HTTP_PORT = "8080";
    process.env.PUBLIC_HTTPS_PORT = "8443";
    expect(addressOrigin({ mode: "lan-http", host: "10.0.0.5" })).toBe("http://10.0.0.5:8080");
    expect(addressOrigin({ mode: "lan-https", host: "10.0.0.5" })).toBe("https://10.0.0.5:8443");
    expect(addressOrigin({ mode: "domain", host: "a.go.th" })).toBe("https://a.go.th");
    expect(addressOrigin({ mode: "proxy", host: "a.go.th" })).toBe("https://a.go.th");
  });

  it("refuses a domain when the certificate ports aren't available", () => {
    process.env.PUBLIC_HTTP_PORT = "8080";
    process.env.PUBLIC_HTTPS_PORT = "443";
    expect(() => parseAddress("domain", "a.go.th")).toThrow(/80 และ 443/);
    expect(parseAddress("proxy", "a.go.th").host).toBe("a.go.th");
    process.env.PUBLIC_HTTP_PORT = "80";
    expect(parseAddress("domain", "a.go.th").host).toBe("a.go.th");
  });

  it("always overwrites the client address header", () => {
    for (const a of [null, ...(["domain", "lan-https", "lan-http", "proxy"] as const).map((mode) => ({ mode, host: "a.go.th" }))]) {
      const text = renderCaddyfile(a);
      expect(text.match(/reverse_proxy/g)).toHaveLength(1);
      expect(text).toContain(a?.mode === "proxy" ? "header_up X-Real-IP {client_ip}" : "header_up X-Real-IP {remote_host}");
    }
    expect(renderCaddyfile({ mode: "proxy", host: "a.go.th" })).toContain("trusted_proxies_strict");
  });

  it("saves and reads back", async () => {
    expect(await readAddress()).toBeNull();
    const dir = (process.env.WEB_CONFIG_DIR = mkdtempSync(path.join(tmpdir(), "web-")));
    expect(await readAddress()).toBeNull();
    const a = parseAddress("lan-https", "10.0.0.5");
    await saveAddress(a);
    expect(await readAddress()).toEqual(a);
    expect(readFileSync(path.join(dir, "Caddyfile"), "utf8")).toContain("tls internal");
  });
});
