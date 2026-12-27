"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton, type FormResult } from "@/components/ui/ActionForm";
import { sendTestMail } from "./actions";

export function TestMailForm({ email }: { email: string }) {
  const [result, setResult] = useState<FormResult | null>(null);
  return (
    <ActionForm action={sendTestMail} onSuccess={setResult} onFailure={setResult}>
      <Field name="to" label="ส่งไปที่" required>
        <input id="to" name="to" type="email" className="form-control" defaultValue={email} />
      </Field>
      <SubmitButton icon="bi-send">ส่งอีเมลทดสอบ</SubmitButton>
      {result && (
        <div className={`alert ${result.ok ? "alert-success" : "alert-danger"} small mt-3 mb-0`} role="status">
          {result.message}
        </div>
      )}
    </ActionForm>
  );
}
