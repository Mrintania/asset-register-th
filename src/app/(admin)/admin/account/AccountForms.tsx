"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { NewPasswordFields } from "@/components/ui/NewPasswordFields";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { useToast } from "@/components/ui/ToastProvider";
import type { StepUp } from "@/lib/step-up";
import {
  changePasswordAction,
  confirmEmailOtpAction,
  confirmTotpAction,
  disableEmailOtpAction,
  disableTotpAction,
  sendEnrollCodeAction,
  sendStepUpCodeAction,
  startTotpAction,
} from "./actions";

const thaiDate = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { dateStyle: "medium" });

/** `id` must be unique per page: the TOTP and e-mail cards can both show one. */
function CodeField({ id, label = "รหัส 6 หลัก" }: { id: string; label?: string }) {
  return (
    <Field name="code" htmlFor={id} label={label} required>
      <input
        id={id}
        name="code"
        className="form-control text-center"
        style={{ letterSpacing: ".4em", maxWidth: 200 }}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
      />
    </Field>
  );
}

/**
 * Re-authentication for a security change: the current password, or a code
 * from an enabled second factor (see lib/step-up.ts). Renders nothing when
 * the account has neither.
 */
function StepUpFields({ req, idPrefix }: { req: StepUp; idPrefix: string }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  if (req.kind === "none") return null;
  if (req.kind === "password")
    return (
      <Field name="currentPassword" htmlFor={`${idPrefix}-password`} label="รหัสผ่านปัจจุบัน" required>
        <PasswordInput id={`${idPrefix}-password`} name="currentPassword" autoComplete="current-password" />
      </Field>
    );
  const send = () =>
    start(async () => {
      const r = await sendStepUpCodeAction();
      toast(r.message, r.ok ? "success" : "danger");
    });
  const label = req.totp && req.email ? "รหัสจากแอป Authenticator หรือรหัสทางอีเมล" : req.totp ? "รหัสจากแอป Authenticator" : "รหัสที่ส่งทางอีเมล";
  return (
    <>
      <p className="small text-secondary mb-2">ยืนยันตัวตนด้วยรหัสขั้นที่ 2 ก่อนเปลี่ยนการตั้งค่านี้</p>
      {req.email && (
        <button type="button" className="btn btn-sm btn-outline-secondary mb-2" onClick={send} disabled={pending}>
          {pending ? <span className="spinner-border spinner-border-sm me-2" aria-hidden /> : <i className="bi bi-send me-2" />}
          ส่งรหัสยืนยันไปที่อีเมล
        </button>
      )}
      <CodeField id={`${idPrefix}-code`} label={label} />
    </>
  );
}

export function ChangePasswordForm({ hasPassword, stepUp }: { hasPassword: boolean; stepUp: StepUp }) {
  return (
    <ActionForm action={changePasswordAction} resetOnSuccess>
      {hasPassword ? (
        <Field name="currentPassword" label="รหัสผ่านปัจจุบัน" required>
          <PasswordInput id="currentPassword" name="currentPassword" autoComplete="current-password" />
        </Field>
      ) : (
        <>
          <p className="small text-secondary">บัญชีนี้ยังไม่มีรหัสผ่าน (เข้าสู่ระบบด้วย Google) — ตั้งรหัสผ่านเพื่อใช้เข้าสู่ระบบอีกช่องทางได้</p>
          <StepUpFields req={stepUp} idPrefix="set-password" />
        </>
      )}
      <NewPasswordFields label="รหัสผ่านใหม่" required />
      <SubmitButton icon="bi-key">บันทึกรหัสผ่าน</SubmitButton>
      <div className="form-text">เครื่องอื่นที่เข้าสู่ระบบอยู่จะถูกออกจากระบบ</div>
    </ActionForm>
  );
}

export function TotpCard({ enabledAt, stepUp }: { enabledAt: string | null; stepUp: StepUp }) {
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const router = useRouter();

  return (
    <div className="card mb-4">
      <div className="card-header fw-medium d-flex justify-content-between align-items-center">
        <span>
          <i className="bi bi-phone me-2" />
          แอป Authenticator (TOTP)
        </span>
        {enabledAt ? <span className="badge text-bg-success">เปิดใช้ตั้งแต่ {thaiDate(enabledAt)}</span> : <span className="badge text-bg-light border">ปิดอยู่</span>}
      </div>
      <div className="card-body">
        {enabledAt ? (
          <ActionForm action={disableTotpAction} resetOnSuccess>
            <p className="small text-secondary">กรอกรหัสปัจจุบันจากแอปเพื่อยืนยันการปิดใช้งาน</p>
            <CodeField id="totp-disable-code" />
            <SubmitButton variant="outline-danger" icon="bi-shield-x">
              ปิดใช้งาน
            </SubmitButton>
          </ActionForm>
        ) : setup ? (
          <div className="row g-3 align-items-start">
            <div className="col-sm-auto text-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- data: URL generated server-side */}
              <img src={setup.qr} alt="QR สำหรับแอป Authenticator" width={200} height={200} className="border rounded" />
            </div>
            <div className="col">
              <ol className="small ps-3">
                <li>เปิดแอป Google Authenticator, Microsoft Authenticator หรือแอปที่รองรับ TOTP</li>
                <li>สแกน QR นี้ หรือพิมพ์รหัสลับด้วยตนเอง:</li>
              </ol>
              <code className="d-block small bg-light border rounded p-2 mb-3 user-select-all" style={{ wordBreak: "break-all" }}>
                {setup.secret.match(/.{1,4}/g)?.join(" ")}
              </code>
              <ActionForm
                action={confirmTotpAction}
                onSuccess={() => {
                  setSetup(null);
                  router.refresh();
                }}
              >
                <CodeField id="totp-enroll-code" label="รหัส 6 หลักจากแอป" />
                <div className="d-flex gap-2">
                  <SubmitButton icon="bi-check2">ยืนยันและเปิดใช้</SubmitButton>
                  <button type="button" className="btn btn-light" onClick={() => setSetup(null)}>
                    ยกเลิก
                  </button>
                </div>
              </ActionForm>
            </div>
          </div>
        ) : (
          <>
            <p className="small text-secondary">ใช้รหัส 6 หลักที่เปลี่ยนทุก 30 วินาทีจากแอปบนมือถือ ใช้งานได้แม้ไม่มีอินเทอร์เน็ตบนมือถือ (แนะนำ)</p>
            <ActionForm
              action={startTotpAction}
              onSuccess={(r) => {
                if (r.ok && r.data) setSetup(r.data as { secret: string; qr: string });
              }}
            >
              <StepUpFields req={stepUp} idPrefix="totp-start" />
              <SubmitButton icon="bi-qr-code">ตั้งค่าแอป Authenticator</SubmitButton>
            </ActionForm>
          </>
        )}
      </div>
    </div>
  );
}

export function EmailOtpCard({
  enabledAt,
  email,
  mailReady,
  stepUp,
}: {
  enabledAt: string | null;
  email: string | null;
  mailReady: boolean;
  stepUp: StepUp;
}) {
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();

  const send = () =>
    start(async () => {
      const r = await sendEnrollCodeAction();
      toast(r.message, r.ok ? "success" : "danger");
      if (r.ok) setSent(true);
    });

  return (
    <div className="card">
      <div className="card-header fw-medium d-flex justify-content-between align-items-center">
        <span>
          <i className="bi bi-envelope me-2" />
          รหัสยืนยันทางอีเมล (Email OTP)
        </span>
        {enabledAt && email ? (
          <span className="badge text-bg-success">เปิดใช้ตั้งแต่ {thaiDate(enabledAt)}</span>
        ) : (
          <span className="badge text-bg-light border">ปิดอยู่</span>
        )}
      </div>
      <div className="card-body">
        {!email ? (
          <p className="small text-secondary mb-0">ต้องมีอีเมลในบัญชีก่อน — ขอให้ผู้ดูแลระบบเพิ่มอีเมลของคุณ</p>
        ) : enabledAt ? (
          <>
            <p className="small text-secondary">ระบบจะส่งรหัส 6 หลักไปที่ {email} ทุกครั้งที่เข้าสู่ระบบ</p>
            <ActionForm action={disableEmailOtpAction} resetOnSuccess confirmText="ต้องการปิดรหัสยืนยันทางอีเมลใช่หรือไม่?">
              <StepUpFields req={stepUp} idPrefix="email-disable" />
              <SubmitButton variant="outline-danger" icon="bi-shield-x">
                ปิดใช้งาน
              </SubmitButton>
            </ActionForm>
          </>
        ) : !mailReady ? (
          <p className="small text-secondary mb-0">ระบบยังไม่ได้ตั้งค่าการส่งอีเมล</p>
        ) : (
          <>
            <p className="small text-secondary">ส่งรหัส 6 หลักไปที่ {email} เมื่อเข้าสู่ระบบ — ใช้เป็นวิธีสำรองได้ถ้าไม่มีมือถือ</p>
            <button type="button" className="btn btn-outline-primary mb-3" onClick={send} disabled={pending}>
              {pending ? <span className="spinner-border spinner-border-sm me-2" aria-hidden /> : <i className="bi bi-send me-2" />}
              {sent ? "ส่งรหัสอีกครั้ง" : "ส่งรหัสยืนยันไปที่อีเมล"}
            </button>
            {sent && (
              <ActionForm
                action={confirmEmailOtpAction}
                onSuccess={() => {
                  setSent(false);
                  router.refresh();
                }}
              >
                <CodeField id="email-enroll-code" label="รหัสที่ได้รับทางอีเมล" />
                <SubmitButton icon="bi-check2">ยืนยันและเปิดใช้</SubmitButton>
              </ActionForm>
            )}
          </>
        )}
      </div>
    </div>
  );
}
