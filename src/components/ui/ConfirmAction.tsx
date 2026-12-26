"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import Modal from "react-bootstrap/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import type { FormResult } from "@/components/ui/ActionForm";

/**
 * Icon/text button → confirmation modal → Server Action. Optionally requires
 * the user to type a phrase (used for destructive actions like clearing demo data).
 */
export function ConfirmAction({
  action,
  title,
  body,
  label,
  icon,
  variant = "outline-danger",
  confirmVariant = "danger",
  confirmLabel = "ยืนยัน",
  typePhrase,
  size = "sm",
  redirectTo,
  ariaLabel,
}: {
  action: () => Promise<FormResult>;
  title: string;
  body: React.ReactNode;
  label?: string;
  icon?: string;
  variant?: string;
  confirmVariant?: string;
  confirmLabel?: string;
  typePhrase?: string;
  size?: "sm" | "lg";
  redirectTo?: string;
  ariaLabel?: string;
}) {
  const [show, setShow] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();

  const run = () =>
    start(async () => {
      try {
        const r = await action();
        toast(r.message, r.ok ? "success" : "danger");
        if (r.ok) {
          setShow(false);
          setTyped("");
          if (redirectTo) router.push(redirectTo);
          else router.refresh();
        }
      } catch {
        toast("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่", "danger");
      }
    });

  return (
    <>
      <button
        type="button"
        className={`btn btn-${variant} ${size === "sm" ? "btn-sm" : ""}`}
        onClick={() => setShow(true)}
        aria-label={ariaLabel ?? label ?? title}
        title={ariaLabel ?? label ?? title}
      >
        {icon && <i className={`bi ${icon} ${label ? "me-1" : ""}`} />}
        {label}
      </button>
      <Modal show={show} onHide={() => !pending && setShow(false)} centered>
        <Modal.Header closeButton={!pending}>
          <Modal.Title as="h5">{title}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {body}
          {typePhrase && (
            <div className="mt-3">
              <label className="form-label small">
                พิมพ์ <code>{typePhrase}</code> เพื่อยืนยัน
              </label>
              <input className="form-control" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
            </div>
          )}
        </Modal.Body>
        <Modal.Footer>
          <button className="btn btn-light" onClick={() => setShow(false)} disabled={pending}>
            ยกเลิก
          </button>
          <button
            className={`btn btn-${confirmVariant}`}
            onClick={run}
            disabled={pending || (!!typePhrase && typed.trim() !== typePhrase)}
          >
            {pending && <span className="spinner-border spinner-border-sm me-2" aria-hidden />}
            {confirmLabel}
          </button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
