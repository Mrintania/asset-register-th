// Commands run inside the container by docker/entrypoint.sh and manage.sh.
// Bundled to cli.cjs by the Dockerfile.
import { Readable } from "node:stream";
import { addressOrigin, parseAddress, readAddress, saveAddress, writeCaddyfile } from "../src/lib/web-address";

const commands: Record<string, (...args: string[]) => Promise<void>> = {
  /** Prints shell `export` lines for the saved address and refreshes the Caddyfile. */
  async "address-env"() {
    const a = await readAddress();
    await writeCaddyfile(a);
    // parseAddress() leaves only [a-z0-9.-], so quoting is safe.
    if (a) console.log(`export AUTH_URL='${addressOrigin(a)}' BASE_URL='${addressOrigin(a)}'`);
  },

  async address() {
    const a = await readAddress();
    console.log(a ? addressOrigin(a) : "");
  },

  async "set-address"(mode, host) {
    const a = parseAddress(mode, host);
    await saveAddress(a);
    console.log(addressOrigin(a));
  },

  /** Prints the running version once the app answers and reaches the database. */
  async health() {
    const res = await fetch("http://127.0.0.1:3000/api/health", { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error("not ready");
    console.log(((await res.json()) as { version: string }).version);
  },

  /** "yes" until the setup wizard is finished. */
  async "setup-needed"() {
    const { setupNeeded } = await import("../src/lib/setup-state");
    console.log((await setupNeeded()) ? "yes" : "no");
  },

  async backup() {
    const [{ createBackup, backupDir }, { prisma }] = await Promise.all([import("../src/lib/backup"), import("../src/lib/db")]);
    const b = await createBackup(prisma, { label: "manual", includeFiles: true });
    console.log(`${backupDir()}/${b.name}`);
  },

  /** A backup file on standard input: checked, then listed on the backup page. */
  async import() {
    const [{ receiveUpload, adoptUpload }, { prisma }] = await Promise.all([import("../src/lib/backup"), import("../src/lib/db")]);
    const tmp = await receiveUpload(Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>, Infinity);
    console.log((await adoptUpload(prisma, tmp)).name);
  },

  async "reset-admin"(username) {
    const [{ prisma }, { issuePasswordToken, RESET_MINUTES }] = await Promise.all([import("../src/lib/db"), import("../src/lib/password-token")]);
    const admins = await prisma.user.findMany({
      where: { role: "ADMIN", isDemo: false, ...(username ? { username: username.toLowerCase() } : {}) },
      select: { id: true, username: true, displayName: true, isActive: true },
    });
    if (admins.length === 0) throw new Error(username ? `ไม่พบผู้ดูแลระบบชื่อ "${username}"` : "ยังไม่มีผู้ดูแลระบบ กรุณาตั้งค่าครั้งแรกบนเว็บก่อน");
    if (admins.length > 1) {
      const names = admins.map((u) => `  ${u.username} (${u.displayName})${u.isActive ? "" : " — ปิดใช้งานอยู่"}`).join("\n");
      throw new Error(`มีผู้ดูแลระบบหลายคน ระบุชื่อผู้ใช้ด้วย: ./manage.sh reset-admin <ชื่อผู้ใช้>\n${names}`);
    }
    const [u] = admins;
    // Whoever can run this owns the server, so also undo a lock-out.
    await prisma.user.update({ where: { id: u.id }, data: { isActive: true, failedLogins: 0, lockedUntil: null } });
    const link = await issuePasswordToken(u.id, "reset");
    await prisma.auditLog.create({
      data: { action: "ออกลิงก์ตั้งรหัสผ่านจากเครื่องเซิร์ฟเวอร์", entityType: "USER", entityId: u.id, by: "manage.sh" },
    });
    console.log(`ลิงก์ตั้งรหัสผ่านใหม่ของ ${u.username} ใช้ได้ครั้งเดียวภายใน ${RESET_MINUTES} นาที:\n${link}`);
  },
};

async function main() {
  const [name = "", ...args] = process.argv.slice(2);
  if (!Object.hasOwn(commands, name)) throw new Error(`unknown command: ${name}`);
  // `docker compose exec` doesn't see what the entrypoint exported.
  const a = name === "address-env" ? null : await readAddress().catch(() => null);
  if (a) process.env.BASE_URL = process.env.AUTH_URL = addressOrigin(a);
  await commands[name](...args);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
