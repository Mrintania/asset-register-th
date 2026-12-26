"use server";

import { AuthError } from "next-auth";
import { signOut } from "@/lib/auth";
import { requestContext } from "@/lib/request-context";
import { rateLimit } from "@/lib/rate-limit";
import { fail, ok, type ActionResult } from "@/lib/action";
import { currentUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { revokeSession } from "@/lib/session";
import { clearChallengeCookie, dropChallenge, failChallenge, passChallenge, readChallenge, startLogin, verifyPasswordLogin } from "@/lib/login";
import { finishLogin } from "@/lib/login-finish";
import { checkEmailCode, checkUserTotp, mfaMethods, sendEmailCode } from "@/lib/mfa";
import { maskEmail } from "@/lib/mail";

const GENERIC = "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีถูกระงับชั่วคราว";

/** data.next: where the client goes after a successful step. */
type Next = { next: string };

/** Per-account limit `max` and per-IP limit `max * 2` within one 15-min window per scope. */
async function limited(scope: string, account: string, max: number, logDetail: Record<string, unknown>): Promise<string | null> {
  const { ip } = await requestContext();
  const byIp = rateLimit(`${scope}:ip:${ip ?? "local"}`, max * 2, 15 * 60_000);
  const byKey = rateLimit(`${scope}:user:${account}`, max, 15 * 60_000);
  if (byIp.ok && byKey.ok) return null;
  if (byIp.firstBlock || byKey.firstBlock) {
    await logAudit({
      action: "จำกัดการเข้าสู่ระบบ",
      entityType: "SECURITY",
      detail: { ...logDetail, by: byIp.ok ? "account" : "ip" },
      actor: null,
    });
  }
  const s = Math.max(byIp.retryAfterSec, byKey.retryAfterSec);
  return `พยายามบ่อยเกินไป กรุณารอ ${Math.ceil(s / 60)} นาที`;
}

async function redeem(token: string): Promise<ActionResult<Next>> {
  try {
    await finishLogin(token);
    return ok("เข้าสู่ระบบสำเร็จ", { next: "/admin" });
  } catch (err) {
    if (err instanceof AuthError) return fail("การเข้าสู่ระบบหมดอายุ กรุณาเริ่มใหม่");
    throw err;
  }
}

export async function loginAction(fd: FormData): Promise<ActionResult<Next>> {
  // Lengths match the old credentialsSchema; longer input can't be a valid
  // login and would only bloat rate-limit keys.
  const username = String(fd.get("username") ?? "").trim().toLowerCase().slice(0, 64);
  const password = String(fd.get("password") ?? "");
  const remember = fd.get("remember") === "on";
  if (!username || !password) return fail("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน");
  if (password.length > 128) return fail(GENERIC);

  // 10 per username / 20 per IP per 15 min (same as before).
  const msg = await limited("login", username, 10, { username });
  if (msg) return fail(msg);

  const user = await verifyPasswordLogin(username, password);
  if (!user) return fail(GENERIC);

  const { token, mfaRequired } = await startLogin(user, "password", remember);
  if (mfaRequired) return ok("ยืนยันตัวตนขั้นที่ 2", { next: "/login/mfa" });
  return redeem(token);
}

export async function sendLoginCodeAction(): Promise<ActionResult> {
  const ch = await readChallenge();
  if (!ch || !ch.mfaRequired) return fail("การเข้าสู่ระบบหมดอายุ กรุณาเริ่มใหม่");
  if (!mfaMethods(ch.user).email) return fail("บัญชีนี้ไม่ได้เปิดใช้รหัสทางอีเมล");
  const msg = await limited("mfa:send", ch.userId, 5, { userId: ch.userId, step: "email_code" });
  if (msg) return fail(msg);
  const r = await sendEmailCode(ch.user, `login:${ch.id}`, "login");
  if (!r.ok) {
    if (r.reason === "too_soon") return fail("เพิ่งส่งรหัสไปแล้ว กรุณารอ 1 นาทีก่อนขอใหม่");
    return fail("ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่หรือใช้แอป Authenticator");
  }
  return ok(`ส่งรหัสไปที่ ${maskEmail(ch.user.email!)} แล้ว`);
}

export async function verifyMfaAction(fd: FormData): Promise<ActionResult<Next>> {
  const ch = await readChallenge();
  if (!ch || !ch.mfaRequired) return fail("การเข้าสู่ระบบหมดอายุ กรุณาเริ่มใหม่", { expired: "1" });
  const method = fd.get("method") === "email" ? "email" : "totp";
  const code = String(fd.get("code") ?? "").replace(/\s/g, "").slice(0, 12);
  if (!/^\d{6}$/.test(code)) return fail("กรุณากรอกรหัส 6 หลัก", { code: "กรุณากรอกรหัส 6 หลัก" });

  const msg = await limited("mfa:verify", ch.userId, 10, { userId: ch.userId, step: "verify" });
  if (msg) return fail(msg);

  const methods = mfaMethods(ch.user);
  const good =
    method === "totp"
      ? methods.totp && (await checkUserTotp(ch.userId, code))
      : methods.email && (await checkEmailCode(ch.userId, `login:${ch.id}`, code));

  if (!good) {
    const usedUp = await failChallenge(ch.id);
    await logAudit({
      action: "ยืนยันตัวตนขั้นที่ 2 ไม่สำเร็จ",
      entityType: "AUTH",
      entityId: ch.userId,
      detail: { method, usedUp },
      actor: null,
    });
    if (usedUp) {
      await clearChallengeCookie();
      return fail("กรอกรหัสผิดเกินจำนวนครั้ง กรุณาเข้าสู่ระบบใหม่", { expired: "1" });
    }
    return fail("รหัสไม่ถูกต้องหรือหมดอายุ", { code: "รหัสไม่ถูกต้องหรือหมดอายุ" });
  }
  await passChallenge(ch.id);
  return redeem(ch.token);
}

export async function cancelLoginAction(): Promise<void> {
  await dropChallenge();
}

export async function logoutAction(): Promise<void> {
  const user = await currentUser();
  if (user) {
    // Kill the server-side session first: the JWT cookie is only cleared in
    // this browser, a copied token must stop working too.
    await revokeSession(user.sessionId);
    await logAudit({ action: "ออกจากระบบ", entityType: "AUTH", entityId: user.id, actor: user });
  }
  await signOut({ redirectTo: "/" });
}
