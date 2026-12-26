import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { isIPv4 } from "node:net";
import path from "node:path";
import { domainToASCII } from "node:url";

// Where people open the site. Only the Docker install manages this: the app
// (setup wizard) or `manage.sh set-address` writes two files to a volume shared
// with Caddy. Caddy watches its Caddyfile; the app reads address.json when it
// starts (docker/entrypoint.sh), so it restarts itself after a change.

export const ADDRESS_MODES = ["domain", "lan-https", "lan-http", "proxy"] as const;
export type AddressMode = (typeof ADDRESS_MODES)[number];
export interface WebAddress {
  mode: AddressMode;
  host: string;
}

/** A Thai reason the typed address can't be used. */
export class AddressError extends Error {}

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const HOSTNAME = new RegExp(`^${LABEL}(?:\\.${LABEL})*$`);

/**
 * Validates and normalises. The result goes into the Caddyfile and a shell
 * environment, so only plain host names and IPv4 addresses get through.
 */
export function parseAddress(mode: unknown, input: unknown): WebAddress {
  if (!ADDRESS_MODES.includes(mode as AddressMode)) throw new AddressError("กรุณาเลือกรูปแบบการเข้าใช้งาน");
  const typed = String(input ?? "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "");
  if (!typed) throw new AddressError("กรุณากรอกที่อยู่เว็บ");
  if (/[:/]/.test(typed)) throw new AddressError("กรอกเฉพาะชื่อโดเมนหรือ IP ไม่ต้องมีพอร์ตหรือเส้นทางต่อท้าย");
  // domainToASCII() silently drops tabs and line breaks.
  if (/\s/.test(typed)) throw new AddressError("ที่อยู่เว็บไม่ถูกต้อง");
  const host = isIPv4(typed) ? typed : domainToASCII(typed);
  const numeric = isIPv4(host);
  // domainToASCII() also turns half-typed numbers such as "1.2.3" into an IP.
  if (host.length > 253 || (numeric ? host !== typed : !HOSTNAME.test(host))) throw new AddressError("ที่อยู่เว็บไม่ถูกต้อง");
  if ((mode === "domain" || mode === "proxy") && (numeric || !host.includes(".")))
    throw new AddressError("รูปแบบนี้ต้องใช้ชื่อโดเมน เช่น asset.example.go.th");
  // The certificate authority connects to exactly these ports.
  if (mode === "domain" && (port("PUBLIC_HTTP_PORT", "80") || port("PUBLIC_HTTPS_PORT", "443")))
    throw new AddressError("แบบมีโดเมนต้องใช้พอร์ต 80 และ 443 แต่เครื่องนี้มีโปรแกรมอื่นใช้อยู่ ให้ใช้โปรแกรมนั้นเป็น reverse proxy แล้วเลือกแบบ “มี reverse proxy”");
  return { mode: mode as AddressMode, host };
}

const port = (name: string, standard: string) => {
  const v = process.env[name];
  return v && /^\d+$/.test(v) && v !== standard ? `:${v}` : "";
};

/** The address people type, e.g. "https://asset.example.go.th". */
export function addressOrigin({ mode, host }: WebAddress): string {
  if (mode === "lan-http") return `http://${host}${port("PUBLIC_HTTP_PORT", "80")}`;
  if (mode === "lan-https") return `https://${host}${port("PUBLIC_HTTPS_PORT", "443")}`;
  return `https://${host}`;
}

// X-Real-IP is always overwritten here, which is what lets the app run with
// TRUST_PROXY_IP_HEADER=true.
const upstream = (clientIp: string, extra: string[] = []) =>
  ["	reverse_proxy app:3000 {", `		header_up X-Real-IP ${clientIp}`, ...extra.map((l) => `		${l}`), "	}"].join("\n");

export function renderCaddyfile(a: WebAddress | null): string {
  const head = "# Written by the app. Change it with ./manage.sh set-address\n";
  if (!a) return `${head}:80 {\n${upstream("{remote_host}")}\n}\n`;
  // Anyone arriving by another name or by IP is sent to the real address.
  const others = `http:// {\n	redir ${addressOrigin(a)}{uri} 302\n}\n`;
  switch (a.mode) {
    case "domain":
      return `${head}${a.host} {\n${upstream("{remote_host}")}\n}\n${others}`;
    case "lan-https":
      // Browsers don't send a server name when the address is an IP. Caddy's own
      // redirect to HTTPS would drop a non-standard port, so only ours is used.
      return `${head}{\n	default_sni ${a.host}\n	auto_https disable_redirects\n	skip_install_trust\n}\nhttps://${a.host} {\n	tls internal\n${upstream("{remote_host}")}\n}\n${others}`;
    case "lan-http":
      return `${head}http://${a.host} {\n${upstream("{remote_host}")}\n}\n${others}`;
    case "proxy":
      // The proxy in front ends HTTPS. The visitor's address is the last one in
      // X-Forwarded-For that isn't on a private network (strict = read from the
      // right, so a visitor can't put a made-up one in front).
      return `${head}{\n	servers {\n		trusted_proxies static private_ranges\n		trusted_proxies_strict\n	}\n}\n:80 {\n${upstream("{client_ip}", [
        `header_up Host ${a.host}`,
        `header_up X-Forwarded-Host ${a.host}`,
        "header_up X-Forwarded-Proto https",
      ])}\n}\n`;
  }
}

/** Folder shared with Caddy; undefined when the address isn't managed here. */
const dir = () => process.env.WEB_CONFIG_DIR || undefined;
export const addressManaged = () => !!dir();

export async function readAddress(): Promise<WebAddress | null> {
  const d = dir();
  if (!d) return null;
  let text: string;
  try {
    text = await readFile(path.join(d, "address.json"), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  const { mode, host } = JSON.parse(text);
  return parseAddress(mode, host);
}

async function replaceFile(file: string, text: string) {
  await writeFile(`${file}.tmp`, text, { mode: 0o644 });
  await rename(`${file}.tmp`, file);
}

/** Caddyfile for the saved address (or for first setup when there is none). */
export async function writeCaddyfile(a: WebAddress | null): Promise<void> {
  await replaceFile(path.join(dir()!, "Caddyfile"), renderCaddyfile(a));
}

export async function saveAddress(a: WebAddress): Promise<void> {
  const d = dir();
  if (!d) throw new AddressError("การติดตั้งแบบนี้ตั้งที่อยู่เว็บจากหน้าเว็บไม่ได้");
  await mkdir(d, { recursive: true });
  await replaceFile(path.join(d, "address.json"), JSON.stringify(a));
  await writeCaddyfile(a);
}
