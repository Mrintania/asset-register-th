"use client";

import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import { NumberPatternEditor } from "@/components/admin/NumberPatternEditor";
import { useTerms } from "@/components/ui/TermsProvider";
import { saveNumberPattern } from "./actions";

export function NumberForm({ mode, pattern, fiscalYear }: { mode: string; pattern: string; fiscalYear: number }) {
  const t = useTerms();
  return (
    <div className="card mb-4">
      <div className="card-header fw-medium">รูปแบบ{t.assetCode}</div>
      <div className="card-body">
        <ActionForm action={saveNumberPattern}>
          <NumberPatternEditor mode={mode} pattern={pattern} fiscalYear={fiscalYear} />
          <SubmitButton icon="bi-save" className="mt-3">
            บันทึกรูปแบบ
          </SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}
