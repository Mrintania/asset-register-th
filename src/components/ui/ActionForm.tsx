"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useState, useTransition } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { LoadingOverlay } from "@/components/ui/LoadingOverlay";

export type FormResult =
  | { ok: true; message: string; data?: unknown }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

const FormCtx = createContext<{ pending: boolean; errors: Record<string, string> }>({
  pending: false,
  errors: {},
});
export const useActionForm = () => useContext(FormCtx);

/**
 * Form that calls a Server Action returning ActionResult, shows a toast for
 * every outcome (an empty success message is silent), disables submit while pending, and optionally
 * redirects or resets on success.
 */
export function ActionForm({
  action,
  children,
  successRedirect,
  resetOnSuccess,
  overlay,
  onSuccess,
  onFailure,
  className,
  confirmText,
}: {
  action: (fd: FormData) => Promise<FormResult>;
  children: React.ReactNode;
  successRedirect?: string;
  resetOnSuccess?: boolean;
  overlay?: string;
  onSuccess?: (r: FormResult) => void;
  onFailure?: (r: FormResult) => void;
  className?: string;
  confirmText?: string;
}) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const toast = useToast();
  const router = useRouter();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    if (confirmText && !window.confirm(confirmText)) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    start(async () => {
      try {
        const r = await action(fd);
        if (r.ok) {
          setErrors({});
          if (r.message) toast(r.message, "success");
          if (resetOnSuccess) form.reset();
          onSuccess?.(r);
          if (successRedirect) router.push(successRedirect);
          else if (!onSuccess) router.refresh();
        } else {
          setErrors(r.fieldErrors ?? {});
          toast(r.message, "danger");
          onFailure?.(r);
        }
      } catch {
        toast("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่", "danger");
      }
    });
  }

  const ctx = useMemo(() => ({ pending, errors }), [pending, errors]);
  return (
    <FormCtx.Provider value={ctx}>
      <form onSubmit={submit} className={className} noValidate aria-busy={pending}>
        <fieldset disabled={pending} className="border-0 p-0 m-0">
          {children}
        </fieldset>
      </form>
      {overlay && <LoadingOverlay show={pending} text={overlay} />}
    </FormCtx.Provider>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  className = "",
  icon,
}: {
  children: React.ReactNode;
  variant?: string;
  className?: string;
  icon?: string;
}) {
  const { pending } = useActionForm();
  return (
    <button type="submit" className={`btn btn-${variant} ${className}`} disabled={pending}>
      {pending ? (
        <span className="spinner-border spinner-border-sm me-2" aria-hidden />
      ) : (
        icon && <i className={`bi ${icon} me-2`} />
      )}
      {children}
    </button>
  );
}

/** Labelled input/select/textarea wrapper that shows the server's field error. */
export function Field({
  name,
  htmlFor,
  label,
  required,
  children,
  hint,
  className = "",
}: {
  name: string;
  /** Input id when it differs from `name` (two fields of one name on a page). */
  htmlFor?: string;
  label: string;
  required?: boolean;
  children: React.ReactElement;
  hint?: string;
  className?: string;
}) {
  const { errors } = useActionForm();
  const err = errors[name];
  return (
    <div className={`mb-3 ${className}`}>
      <label htmlFor={htmlFor ?? name} className="form-label">
        {label} {required && <span className="text-danger">*</span>}
      </label>
      <div className={err ? "is-invalid-wrap" : undefined}>{children}</div>
      {err ? <div className="invalid-feedback d-block">{err}</div> : hint && <div className="form-text">{hint}</div>}
    </div>
  );
}
