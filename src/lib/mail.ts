import "server-only";
import { createTransport, type Transporter } from "nodemailer";

// Outgoing e-mail over SMTP (e.g. Google Workspace smtp-relay.gmail.com or
// smtp.gmail.com + app password for no-reply@signalschool.ac.th).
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

/** "s****@signalschool.ac.th" for showing where a code was sent. */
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
