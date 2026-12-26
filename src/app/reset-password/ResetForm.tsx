"use client";

import { useRouter } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import { NewPasswordFields } from "@/components/ui/NewPasswordFields";
import { resetPasswordAction } from "./actions";

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  return (
    <ActionForm action={resetPasswordAction} onSuccess={() => router.replace("/login?reset=1")}>
      <input type="hidden" name="token" value={token} />
      <NewPasswordFields label="รหัสผ่านใหม่" required />
      <SubmitButton className="w-100" icon="bi-key">
        บันทึกรหัสผ่าน
      </SubmitButton>
    </ActionForm>
  );
}
