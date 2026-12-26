"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/ActionForm";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { loginAction } from "./actions";

const nextOf = (r: FormResult) => (r.ok && (r.data as { next?: string } | undefined)?.next) || "/admin";

export function LoginForm({ google, domain }: { google: boolean; domain: string }) {
  const router = useRouter();
  const [remember, setRemember] = useState(true);
  return (
    <>
      <ActionForm action={loginAction} onSuccess={(r) => router.push(nextOf(r))}>
        <div className="mb-3">
          <label htmlFor="username" className="form-label">
            ชื่อผู้ใช้
          </label>
          <div className="input-group">
            <span className="input-group-text">
              <i className="bi bi-person" />
            </span>
            <input id="username" name="username" className="form-control" autoComplete="username" required autoFocus />
          </div>
        </div>
        <div className="mb-3">
          <div className="d-flex justify-content-between align-items-baseline">
            <label htmlFor="password" className="form-label">
              รหัสผ่าน
            </label>
            <Link href="/forgot-password" className="small text-decoration-none">
              ลืมรหัสผ่าน?
            </Link>
          </div>
          <PasswordInput id="password" name="password" icon="bi-key" autoComplete="current-password" required />
        </div>
        <div className="form-check mb-4">
          <input
            className="form-check-input"
            type="checkbox"
            id="remember"
            name="remember"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          <label className="form-check-label small" htmlFor="remember">
            จดจำการเข้าสู่ระบบ (ไม่ต้องเข้าสู่ระบบใหม่เมื่อปิดหน้าต่าง)
          </label>
        </div>
        <SubmitButton className="w-100" icon="bi-box-arrow-in-right">
          เข้าสู่ระบบ
        </SubmitButton>
      </ActionForm>
      {google && (
        <>
          <div className="d-flex align-items-center gap-2 my-3 text-secondary small">
            <hr className="flex-grow-1 m-0" />
            หรือ
            <hr className="flex-grow-1 m-0" />
          </div>
          {/* A plain link: the start route redirects to Google (form-action CSP stays 'self'). */}
          <a href={`/api/oauth/google/start?remember=${remember ? 1 : 0}`} className="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-center gap-2">
            <GoogleIcon />
            เข้าสู่ระบบด้วย Google
          </a>
          <div className="form-text text-center">เฉพาะบัญชี @{domain} ที่ผู้ดูแลระบบลงทะเบียนไว้แล้ว</div>
        </>
      )}
    </>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
