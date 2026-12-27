import "server-only";
import { createTransport, type Transporter } from "nodemailer";

// Outgoing e-mail over SMTP (e.g. Google Workspace smtp-relay.gmail.com or
// smtp.gmail.com + app password for no-reply@example.go.th).
// Without SMTP_HOST: production refuses to send (callers show "e-mail is not
// set up"); development prints the message to the server console instead so
// reset links and codes can be tested locally.

export function mailConfigured(): boolean {
  return !!process.env.SMTP_HOST;
}

/** True when features that depend on e-mail (reset links, e-mail OTP) can work. */
export function canSendMail(): boolean {
  return mailConfigured() || process.env.NODE_ENV !== "production";
}

let transport: Transporter | null = null;
function smtp(): Transporter {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transport = createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      requireTLS: port !== 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transport;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export class MailNotConfiguredError extends Error {
  constructor() {
    super("SMTP is not configured");
    this.name = "MailNotConfiguredError";
  }
}

export async function sendMail(m: Mail): Promise<void> {
  if (!mailConfigured()) {
    if (process.env.NODE_ENV === "production") throw new MailNotConfiguredError();
    console.info(`[mail:dev] to=${m.to} subject=${m.subject}\n${m.text}`);
    return;
  }
  await smtp().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: m.to,
    subject: m.subject,
    text: m.text,
    html: m.html,
  });
}

/** Fire-and-forget: the caller's response must not wait for (or reveal) SMTP. */
export function sendMailInBackground(m: Mail, what: string): void {
  sendMail(m).catch((err) => console.error(`[mail] failed to send ${what}`, err));
}

/** Why a message couldn't be sent, for the person who can fix the settings. Never includes credentials. */
export function mailErrorHint(e: unknown): string {
  // nodemailer reports most socket errors as ESOCKET and keeps the cause here.
  const { code: outer = "", originalCode, responseCode = 0 } = (e ?? {}) as { code?: string; originalCode?: string; responseCode?: number };
  const code = originalCode ?? outer;
  if (e instanceof MailNotConfiguredError) return "ยังไม่ได้ตั้งค่า SMTP_HOST";
  if (code === "EAUTH") return "ชื่อผู้ใช้หรือรหัสผ่านของเซิร์ฟเวอร์อีเมลไม่ถูกต้อง (SMTP_USER, SMTP_PASS) — Gmail ต้องใช้รหัสผ่านสำหรับแอป";
  if (code === "EDNS" || code === "ENOTFOUND" || code === "EAI_AGAIN") return "หาเซิร์ฟเวอร์อีเมลไม่พบ ตรวจชื่อใน SMTP_HOST และ DNS ของเครื่อง";
  if (["ECONNECTION", "ETIMEDOUT", "ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH"].includes(code))
    return "ติดต่อเซิร์ฟเวอร์อีเมลไม่ได้ ตรวจ SMTP_PORT และไฟร์วอลล์ของหน่วยว่าเปิดให้เครื่องนี้ออกไปที่พอร์ตนั้น";
  if (outer === "ETLS" || outer === "ESOCKET") return "เชื่อมต่อแบบเข้ารหัสไม่สำเร็จ ตรวจ SMTP_PORT กับ SMTP_SECURE (พอร์ต 465 ใช้ true, พอร์ต 587 ใช้ false)";
  if (code === "EENVELOPE" || responseCode >= 500) return "เซิร์ฟเวอร์อีเมลไม่รับผู้ส่งหรือผู้รับนี้ ตรวจ MAIL_FROM และอีเมลปลายทาง";
  return "ส่งไม่สำเร็จ ให้ผู้ดูแลเครื่องดูบันทึกการทำงานของแอป";
}

/** "s****@example.go.th" for showing where a code was sent. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}${"*".repeat(Math.max(3, local.length - 1))}@${domain}`;
}

/** Public origin for links in e-mails (never the request's Host header). */
export function siteUrl(): string {
  const abs = [process.env.BASE_URL, process.env.AUTH_URL].find((v) => v && /^https?:\/\//.test(v));
  return (abs ?? "http://localhost:3000").replace(/\/+$/, "");
}
