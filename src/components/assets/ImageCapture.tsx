"use client";
/* eslint-disable @next/next/no-img-element -- local blob preview */

import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";

const MAX_SIDE = 1600;
const QUALITY = 0.8;
const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

/**
 * Downscale to ≤1600px and re-encode as JPEG in the browser (saves mobile data).
 * A 12 MP photo decodes to ~48 MB of pixels: the bitmap and canvas backing
 * store are released explicitly on every path (iOS Safari in particular keeps
 * canvas memory until the element is shrunk, and caps total canvas memory).
 */
async function compress(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas");
  let blob: Blob | null;
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", QUALITY));
  } finally {
    bitmap.close(); // no-op if already closed
    canvas.width = canvas.height = 0;
  }
  if (!blob) throw new Error("encode failed");
  const base = file.name.replace(/\.[^.]+$/, "") || "photo";
  return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
}

const fmtSize = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`);

/**
 * Two ways in (SRS §5.4): rear camera or file picker. The compressed result is
 * placed into a hidden <input name={name}> so the surrounding form's FormData
 * carries it — nothing is stored in the browser.
 */
export function ImageCapture({
  name = "image",
  currentUrl,
  onBusy,
}: {
  name?: string;
  currentUrl?: string | null;
  onBusy?: (busy: boolean) => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);
  const outRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ url: string; name: string; size: number; original: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview.url)), [preview]);

  async function handle(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      toast("รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP", "danger");
      return;
    }
    setBusy(true);
    onBusy?.(true);
    try {
      let out: File;
      try {
        out = await compress(file);
      } catch {
        out = file; // e.g. very old browser — the server re-encodes anyway
      }
      if (out.size > MAX_BYTES) {
        toast("ไฟล์รูปภาพใหญ่เกิน 10 MB", "danger");
        return;
      }
      const dt = new DataTransfer();
      dt.items.add(out);
      outRef.current!.files = dt.files;
      setPreview({ url: URL.createObjectURL(out), name: out.name, size: out.size, original: file.size });
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  function clear() {
    if (outRef.current) outRef.current.value = "";
    setPreview(null);
  }

  const shown = preview?.url ?? currentUrl ?? null;

  return (
    <div className="border rounded-3 p-3 bg-light">
      <input ref={outRef} type="file" name={name} className="d-none" tabIndex={-1} aria-hidden />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="d-none" onChange={handle} />
      <input ref={pickerRef} type="file" accept={ACCEPT} className="d-none" onChange={handle} />

      <div className="d-flex flex-column flex-sm-row gap-3 align-items-sm-center">
        <div
          className="bg-white border rounded-3 d-flex align-items-center justify-content-center overflow-hidden flex-shrink-0"
          style={{ width: 140, height: 105 }}
        >
          {busy ? (
            <span className="spinner-border text-primary" aria-label="กำลังย่อรูป" />
          ) : shown ? (
            <img src={shown} alt="ตัวอย่างรูป" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <i className="bi bi-image text-secondary fs-1" />
          )}
        </div>
        <div className="flex-grow-1">
          {preview ? (
            <div className="small mb-2">
              <div className="fw-medium text-truncate">{preview.name}</div>
              <div className="text-secondary">
                {fmtSize(preview.size)}
                {preview.original !== preview.size && <> (ย่อจาก {fmtSize(preview.original)})</>} — ยังไม่บันทึก กด “บันทึก” เพื่อยืนยัน
              </div>
            </div>
          ) : (
            <div className="small text-secondary mb-2">
              {currentUrl ? "รูปปัจจุบัน — เลือกรูปใหม่เพื่อเปลี่ยน" : "ยังไม่มีรูป"} · JPG/PNG/WEBP ไม่เกิน 10 MB
            </div>
          )}
          <div className="d-flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => cameraRef.current?.click()} disabled={busy}>
              <i className="bi bi-camera me-1" />
              ถ่ายภาพ
            </button>
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => pickerRef.current?.click()} disabled={busy}>
              <i className="bi bi-folder2-open me-1" />
              {preview || currentUrl ? "เปลี่ยนรูป" : "เลือกรูปจากเครื่อง"}
            </button>
            {preview && (
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={clear}>
                <i className="bi bi-x-lg me-1" />
                ยกเลิกรูปนี้
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
