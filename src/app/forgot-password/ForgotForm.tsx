"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { requestResetAction } from "./actions";

export function ForgotForm() {
  const [done, setDone] = useState<string | null>(null);
  if (done)
    return (
      <div className="alert alert-success small mb-0" role="status">
        <i className="bi bi-envelope-check me-2" />
        {done}
      </div>
    );
  return (
    <ActionForm action={requestResetAction} onSuccess={(r) => setDone(r.message)}>
      <Field name="identifier" label="ชื่อผู้ใช้ หรืออีเมล" required>
        <input id="identifier" name="identifier" className="form-control" autoComplete="username" autoFocus />
      </Field>
      <SubmitButton className="w-100" icon="bi-send">
        ส่งลิงก์ตั้งรหัสผ่านใหม่
      </SubmitButton>
    </ActionForm>
  );
}
