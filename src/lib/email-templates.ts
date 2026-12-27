import "server-only";
import type { Mail } from "@/lib/mail";

// Plain, table-free HTML so it renders the same in Gmail, Outlook and phones.
// Every interpolated value is escaped; links are built by the server only.

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Who the mail is from, as set on the settings page. */
export interface MailBrand {
  systemName: string;
  organizationName: string;
}
const FOOTER = "อีเมลนี้ส่งโดยอัตโนมัติ กรุณาอย่าตอบกลับ หากคุณไม่ได้เป็นผู้ดำเนินการ โปรดแจ้งผู้ดูแลระบบทันที";

function layout(b: MailBrand, title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="th"><body style="margin:0;background:#f4f6fa;font-family:Tahoma,Arial,sans-serif;color:#1f2937">
<div style="max-width:560px;margin:24px auto;background:#fff;border-radius:8px;border:1px solid #e5e7eb;padding:28px">
<div style="font-size:13px;color:#1d3f72;font-weight:bold;margin-bottom:12px">${esc(`${b.systemName} ${b.organizationName}`)}</div>
<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>
${bodyHtml}
<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px">
<div style="font-size:12px;color:#6b7280">${esc(FOOTER)}</div>
</div></body></html>`;
}

const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="background:#1d3f72;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block">${esc(label)}</a></p>
<p style="font-size:12px;color:#6b7280;word-break:break-all">หากกดปุ่มไม่ได้ ให้คัดลอกลิงก์นี้ไปเปิดในเบราว์เซอร์:<br>${esc(href)}</p>`;

export function resetPasswordMail(b: MailBrand, to: string, name: string, link: string, minutes: number): Mail {
  const title = "ตั้งรหัสผ่านใหม่";
  return {
    to,
    subject: `[${b.systemName}] ${title}`,
    text: `เรียน ${name}\n\nมีการขอตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ เปิดลิงก์นี้ภายใน ${minutes} นาที (ใช้ได้ครั้งเดียว):\n${link}\n\nหากคุณไม่ได้ขอ ไม่ต้องดำเนินการใด ๆ รหัสผ่านเดิมยังใช้ได้\n\n${FOOTER}`,
    html: layout(
      b,
      title,
      `<p>เรียน ${esc(name)}</p><p>มีการขอตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ กดปุ่มด้านล่างภายใน <b>${minutes} นาที</b> (ใช้ได้ครั้งเดียว)</p>${button(link, "ตั้งรหัสผ่านใหม่")}<p>หากคุณไม่ได้ขอ ไม่ต้องดำเนินการใด ๆ รหัสผ่านเดิมยังใช้ได้</p>`,
    ),
  };
}

export function inviteMail(b: MailBrand, to: string, name: string, username: string, link: string, hours: number, google: boolean): Mail {
  const title = "เปิดใช้งานบัญชีผู้ใช้";
  const googleLine = google ? "หรือเข้าสู่ระบบด้วยปุ่ม “เข้าสู่ระบบด้วย Google” โดยใช้บัญชีอีเมลนี้ได้ทันที" : "";
  return {
    to,
    subject: `[${b.systemName}] ${title}`,
    text: `เรียน ${name}\n\nผู้ดูแลระบบได้สร้างบัญชีให้คุณแล้ว ชื่อผู้ใช้: ${username}\nตั้งรหัสผ่านของคุณภายใน ${hours} ชั่วโมง:\n${link}\n${googleLine}\n\n${FOOTER}`,
    html: layout(
      b,
      title,
      `<p>เรียน ${esc(name)}</p><p>ผู้ดูแลระบบได้สร้างบัญชีให้คุณแล้ว<br>ชื่อผู้ใช้: <b>${esc(username)}</b></p><p>กรุณาตั้งรหัสผ่านภายใน <b>${hours} ชั่วโมง</b></p>${button(link, "ตั้งรหัสผ่าน")}${googleLine ? `<p>${esc(googleLine)}</p>` : ""}`,
    ),
  };
}

export function otpMail(b: MailBrand, to: string, name: string, code: string, minutes: number, purpose: "login" | "enroll" | "verify"): Mail {
  const title =
    purpose === "login"
      ? "รหัสยืนยันการเข้าสู่ระบบ"
      : purpose === "enroll"
        ? "รหัสยืนยันการเปิดใช้ OTP ทางอีเมล"
        : "รหัสยืนยันการเปลี่ยนการตั้งค่าความปลอดภัย";
  return {
    to,
    subject: `[${b.systemName}] ${title}: ${code}`,
    text: `เรียน ${name}\n\n${title}: ${code}\nรหัสนี้ใช้ได้ภายใน ${minutes} นาที ห้ามเปิดเผยรหัสนี้กับผู้อื่น เจ้าหน้าที่จะไม่ขอรหัสนี้จากคุณ\n\n${FOOTER}`,
    html: layout(
      b,
      title,
      `<p>เรียน ${esc(name)}</p><p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:16px 0">${esc(code)}</p><p>รหัสนี้ใช้ได้ภายใน <b>${minutes} นาที</b> ห้ามเปิดเผยรหัสนี้กับผู้อื่น เจ้าหน้าที่จะไม่ขอรหัสนี้จากคุณ</p>`,
    ),
  };
}

export function testMail(b: MailBrand, to: string): Mail {
  const title = "ทดสอบการส่งอีเมล";
  const body = "ถ้าคุณอ่านข้อความนี้ได้ แสดงว่าระบบส่งอีเมลได้ตามปกติ";
  return { to, subject: `[${b.systemName}] ${title}`, text: `${body}\n\n${FOOTER}`, html: layout(b, title, `<p>${body}</p>`) };
}
