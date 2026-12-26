"use client";

import { createContext, useCallback, useContext, useState } from "react";
import Toast from "react-bootstrap/Toast";
import ToastContainer from "react-bootstrap/ToastContainer";

type Variant = "success" | "danger" | "warning" | "info";
interface Item {
  id: number;
  message: string;
  variant: Variant;
}

// Older toasts are dropped beyond this, so a burst of errors can't pile up
// DOM nodes and timers indefinitely.
const MAX_TOASTS = 5;

const ToastCtx = createContext<(message: string, variant?: Variant) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const push = useCallback((message: string, variant: Variant = "success") => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, message, variant }].slice(-MAX_TOASTS));
  }, []);
  const remove = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <ToastContainer position="top-end" className="p-3 position-fixed" style={{ zIndex: 2100 }}>
        {items.map((t) => (
          <Toast
            key={t.id}
            bg={t.variant}
            onClose={() => remove(t.id)}
            delay={t.variant === "danger" ? 7000 : 3500}
            autohide
          >
            <Toast.Body className={t.variant === "warning" ? "text-dark" : "text-white"}>
              <div className="d-flex align-items-start gap-2">
                <i
                  className={`bi ${
                    t.variant === "success"
                      ? "bi-check-circle-fill"
                      : t.variant === "danger"
                        ? "bi-x-circle-fill"
                        : "bi-info-circle-fill"
                  }`}
                />
                <span className="flex-grow-1">{t.message}</span>
                <button
                  type="button"
                  className="btn-close btn-close-white ms-2"
                  aria-label="ปิด"
                  onClick={() => remove(t.id)}
                />
              </div>
            </Toast.Body>
          </Toast>
        ))}
      </ToastContainer>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
