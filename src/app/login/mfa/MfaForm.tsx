"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ActionForm, Field, SubmitButton, type FormResult } from "@/components/ui/ActionForm";
import { useToast } from "@/components/ui/ToastProvider";
import { cancelLoginAction, sendLoginCodeAction, verifyMfaAction } from "../actions";

export function MfaForm({ totp, email }: { totp: boolean; email: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [method, setMethod] = useState<"totp" | "email">(totp ? "totp" : "email");
  const [sent, setSent] = useState(false);
  const [sending, startSend] = useTransition();

  const after = (r: FormResult) => router.push((r.ok && (r.data as { next?: string } | undefined)?.next) || "/admin");

  function send() {
    startSend(async () => {
      const r = await sendLoginCodeAction();
      toast(r.message, r.ok ? "success" : "danger");
      if (r.ok) setSent(true);
    });
  }

  return (
    <>
      {totp && email && (
        <div className="btn-group w-100 mb-3" role="group" aria-label="วิธียืนยันตัวตน">
          <button type="button" className={`btn btn-sm ${method === "totp" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setMethod("totp")}>
            <i className="bi bi-phone me-1" />
            แอป Authenticator
          </button>
          <button type="button" className={`btn btn-sm ${method === "email" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setMethod("email")}>
            <i className="bi bi-envelope me-1" />
            รหัสทางอีเมล
          </button>
        </div>
      )}

      {method === "totp" ? (
        <p className="small text-secondary">เปิดแอป Authenticator แล้วกรอกรหัส 6 หลักของระบบครุภัณฑ์</p>
      ) : (
        <div className="mb-3">
          <p className="small text-secondary mb-2">ระบบจะส่งรหัส 6 หลักไปที่ {email} (ใช้ได้ 10 นาที)</p>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={send} disabled={sending}>
            {sending ? <span className="spinner-border spinner-border-sm me-2" aria-hidden /> : <i className="bi bi-send me-2" />}
            {sent ? "ส่งรหัสอีกครั้ง" : "ส่งรหัสไปที่อีเมล"}
          </button>
        </div>
      )}

      <ActionForm
        key={method}
        action={verifyMfaAction}
        onSuccess={after}
        onFailure={(r) => {
          if (!r.ok && r.fieldErrors?.expired) router.push("/login?error=expired");
        }}
      >
        <input type="hidden" name="method" value={method} />
        <Field name="code" label="รหัสยืนยัน" required>
          <input
            id="code"
            name="code"
            className="form-control form-control-lg text-center"
            style={{ letterSpacing: ".5em" }}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={7}
            autoFocus
          />
        </Field>
        <SubmitButton className="w-100" icon="bi-shield-check">
          ยืนยัน
        </SubmitButton>
      </ActionForm>
      <form
        action={async () => {
          await cancelLoginAction();
          router.push("/login");
        }}
        className="text-center mt-3"
      >
        <button type="submit" className="btn btn-link btn-sm text-secondary">
          ยกเลิกการเข้าสู่ระบบ
        </button>
      </form>
    </>
  );
}
