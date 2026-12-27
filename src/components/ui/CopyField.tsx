"use client";

import { useRef, useState } from "react";

/**
 * Copy text, also over plain http (a unit's own network) where browsers have
 * no navigator.clipboard. False = the person has to press Ctrl+C themselves.
 */
export async function copyFrom(el: HTMLInputElement | HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(el.value);
    return true;
  } catch {
    el.focus();
    el.select();
    return document.execCommand("copy");
  }
}

/** Read-only text with a copy button. */
export function CopyField({ value, label, rows }: { value: string; label: string; rows?: number }) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [state, setState] = useState<"" | "done" | "manual">("");
  const props = { ref, readOnly: true, value, "aria-label": label, className: "form-control font-monospace small", onFocus: () => ref.current?.select() };
  return (
    <>
      <div className="input-group">
        {rows ? <textarea {...props} rows={rows} wrap="off" /> : <input {...props} />}
        <button
          type="button"
          className="btn btn-outline-primary"
          onClick={async () => ref.current && setState((await copyFrom(ref.current)) ? "done" : "manual")}
        >
          <i className={`bi ${state === "done" ? "bi-check-lg" : "bi-clipboard"} me-1`} aria-hidden />
          {state === "done" ? "คัดลอกแล้ว" : "คัดลอก"}
        </button>
      </div>
      <div className="small text-warning-emphasis" role="status">
        {state === "manual" && "เบราว์เซอร์ไม่ยอมให้คัดลอกอัตโนมัติ กด Ctrl+C (Mac: ⌘C)"}
      </div>
    </>
  );
}
