"use client";

import { useState } from "react";

/** Password field with a show/hide (eye) toggle. Extra props go to the <input>. */
export function PasswordInput({
  icon,
  className = "",
  ...props
}: Omit<React.ComponentPropsWithRef<"input">, "type"> & { icon?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-group">
      {icon && (
        <span className="input-group-text">
          <i className={`bi ${icon}`} />
        </span>
      )}
      <input {...props} type={show ? "text" : "password"} className={`form-control ${className}`} />
      <button
        type="button"
        className="btn btn-outline-secondary"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
        aria-pressed={show}
        title={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
        tabIndex={-1}
      >
        <i className={`bi ${show ? "bi-eye-slash" : "bi-eye"}`} />
      </button>
    </div>
  );
}

const LEVELS = [
  { label: "อ่อนมาก", variant: "danger" },
  { label: "อ่อน", variant: "danger" },
  { label: "พอใช้", variant: "warning" },
  { label: "ดี", variant: "info" },
  { label: "แข็งแรงมาก", variant: "success" },
] as const;

/**
 * Rough 0–4 strength score for UI feedback only — the server's passwordSchema
 * is the real policy. Anything under the 12-char minimum caps at 1.
 */
export function passwordScore(pw: string): number {
  if (!pw) return 0;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  let score = 0;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (classes >= 3) score++;
  if (classes === 4) score++;
  if (/(.)\1{2,}/.test(pw) || /^(?:\d+|[a-z]+|[A-Z]+)$/.test(pw)) score--;
  if (pw.length < 12) score = Math.min(score, 1);
  return Math.max(0, Math.min(4, score));
}

export function PasswordStrength({ value }: { value: string }) {
  if (!value) return null;
  const score = passwordScore(value);
  const { label, variant } = LEVELS[score];
  return (
    <div className="mt-2" aria-live="polite">
      <div
        className="progress"
        style={{ height: 6 }}
        role="progressbar"
        aria-label="ความแข็งแรงของรหัสผ่าน"
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={score}
      >
        <div className={`progress-bar bg-${variant}`} style={{ width: `${((score + 1) / 5) * 100}%` }} />
      </div>
      <div className={`small mt-1 text-${variant === "info" ? "info-emphasis" : variant}`}>
        ความแข็งแรง: {label}
      </div>
    </div>
  );
}
