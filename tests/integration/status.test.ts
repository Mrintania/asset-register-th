// Hand-over links, the status page's checks, and the hint for each way SMTP can fail.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { hasUsablePassword } from "@/lib/password";

const url = process.env.TEST_DATABASE_URL;
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : (null as unknown as PrismaClient);

describe.skipIf(!url)("links and status", () => {
  let dir = "";
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    dir = await mkdtemp(path.join(tmpdir(), "status-"));
    process.env.UPLOAD_DIR = path.join(dir, "uploads");
    process.env.BACKUP_DIR = path.join(dir, "backups");
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { username: { startsWith: "link-" } } });
    await prisma.auditLog.deleteMany({ where: { action: "สำรองข้อมูลอัตโนมัติล้มเหลว" } });
    await prisma.$disconnect();
    await rm(dir, { recursive: true, force: true });
  });

  it("hand-over links last 72 hours, one per user, and point at the site's address", async () => {
    vi.stubEnv("BASE_URL", "http://10.0.0.5");
    const { issueHandoverLinks, findPasswordToken } = await import("@/lib/password-token");
    const rows = await Promise.all(
      ["!none", "$argon2id$v=19$m=1$a$b"].map((passwordHash, i) => prisma.user.create({ data: { username: `link-${i}`, displayName: "x", passwordHash } })),
    );
    const users = rows.map((u) => ({ id: u.id, hasPassword: hasUsablePassword(u.passwordHash) }));
    const old = await issueHandoverLinks(users);
    const links = await issueHandoverLinks(users);
    const token = (l: string) => new URL(l).searchParams.get("token")!;
    expect(links.get(users[0].id)).toMatch(/^http:\/\/10\.0\.0\.5\/reset-password\?token=/);
    expect(await findPasswordToken(token(old.get(users[0].id)!))).toBeNull();
    for (const [i, purpose] of ["invite", "reset"].entries()) {
      const row = await findPasswordToken(token(links.get(users[i].id)!));
      expect(row).toMatchObject({ purpose, user: { id: users[i].id } });
      expect(row!.expiresAt.getTime() - Date.now()).toBeGreaterThan(71 * 3600_000);
    }
  });

  it("backup line: none → fresh → failed since → damaged", async () => {
    const { systemStatus } = await import("@/lib/status");
    const { createBackup, latestBackup } = await import("@/lib/backup");
    const line = async (now?: Date) => (await systemStatus(prisma, now)).find((c) => c.label.startsWith("ไฟล์สำรองล่าสุด"))!;
    expect((await line()).state).toBe("warn");
    const b = await createBackup(prisma, { label: "auto", includeFiles: false });
    expect((await line()).state).toBe("ok");
    expect((await line(new Date(Date.now() + 40 * 3600_000))).state).toBe("warn");
    await prisma.auditLog.create({ data: { action: "สำรองข้อมูลอัตโนมัติล้มเหลว", entityType: "BACKUP", by: "t", timestamp: new Date(Date.now() + 5000) } });
    expect((await line()).state).toBe("fail");
    await prisma.auditLog.deleteMany({ where: { action: "สำรองข้อมูลอัตโนมัติล้มเหลว" } });
    // An uploaded file from elsewhere is not this server's backup.
    await writeFile(path.join(process.env.BACKUP_DIR!, "edu-logmis-2999-01-01-000000-upload.tar.gz"), "x");
    expect((await latestBackup())!.name).toBe(b.name);
    await writeFile(path.join(process.env.BACKUP_DIR!, "edu-logmis-2998-01-01-000000-manual.tar.gz"), "x");
    expect((await line()).hint).toContain("เสียหาย");
  });

  describe("SMTP failures", () => {
    let server: Server | null = null;
    afterEach(() => server?.close());
    /** A fake SMTP server; `reply` answers each command line. */
    const listen = (greeting: string, reply: (line: string) => string) =>
      new Promise<number>((resolve) => {
        server = createServer((s) => {
          s.on("error", () => {});
          s.write(greeting);
          s.on("data", (d) => {
            const r = reply(String(d));
            if (r) s.write(r);
          });
        }).listen(0, "127.0.0.1", () => resolve((server!.address() as { port: number }).port));
      });
    const hint = async (env: Record<string, string>) => {
      vi.resetModules();
      for (const [k, v] of Object.entries({ SMTP_HOST: "127.0.0.1", MAIL_FROM: "a@example.go.th", ...env })) vi.stubEnv(k, v);
      const { sendMail, mailErrorHint } = await import("@/lib/mail");
      return sendMail({ to: "b@example.go.th", subject: "t", text: "t", html: "t" }).then(() => "sent", mailErrorHint);
    };

    it("closed port → firewall/port hint", async () => expect(await hint({ SMTP_PORT: "1" })).toContain("ไฟร์วอลล์"));
    it("unknown host → DNS hint", async () => expect(await hint({ SMTP_HOST: "no-such-host.invalid" })).toContain("SMTP_HOST"));
    it("server without encryption → TLS hint", async () => {
      const port = await listen("220 x\r\n", (l) => (/^EHLO/.test(l) ? "250 x\r\n" : "502 no\r\n"));
      expect(await hint({ SMTP_PORT: String(port) })).toContain("SMTP_SECURE");
    });
    it("plain server on an encrypted setting → TLS hint", async () => {
      const port = await listen("220 x\r\n", () => "");
      expect(await hint({ SMTP_PORT: String(port), SMTP_SECURE: "true" })).toContain("SMTP_SECURE");
    });
  });
});
