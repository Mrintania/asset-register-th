"use client";

import { useEffect, useRef, useState } from "react";
import { Field } from "@/components/ui/ActionForm";
import { PasswordInput, PasswordStrength } from "@/components/ui/PasswordInput";

const PW_HINT = "อย่างน้อย 12 ตัวอักษร ห้ามมีชื่อผู้ใช้/ชื่อจริง";

/** Password + confirmation with a strength bar and a live match check. */
export function NewPasswordFields({ label, required }: { label: string; required?: boolean }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  // ActionForm's resetOnSuccess calls form.reset(); clear the meter with it.
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const clear = () => {
      setPw("");
      setConfirm("");
    };
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, []);

  const mismatch = confirm.length > 0 && pw !== confirm;
  return (
    <>
      <Field name="password" label={label} required={required} hint={PW_HINT}>
        <div>
          <PasswordInput
            ref={ref}
            id="password"
            name="password"
            autoComplete="new-password"
            onChange={(e) => setPw(e.target.value)}
          />
          <PasswordStrength value={pw} />
        </div>
      </Field>
      <Field name="passwordConfirm" label="ยืนยันรหัสผ่านอีกครั้ง" required={required}>
        <div>
          <PasswordInput
            id="passwordConfirm"
            name="passwordConfirm"
            autoComplete="new-password"
            className={mismatch ? "is-invalid" : confirm && !mismatch ? "is-valid" : ""}
            onChange={(e) => setConfirm(e.target.value)}
          />
          {mismatch && <div className="small text-danger mt-1">รหัสผ่านไม่ตรงกัน</div>}
          {confirm && !mismatch && (
            <div className="small text-success mt-1">
              <i className="bi bi-check-circle me-1" />
              รหัสผ่านตรงกัน
            </div>
          )}
        </div>
      </Field>
    </>
  );
}
