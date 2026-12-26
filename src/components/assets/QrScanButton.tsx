"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Modal from "react-bootstrap/Modal";
import { codeFromQr } from "@/lib/qr-code";

type Decode = (video: HTMLVideoElement) => Promise<string | null>;

// The native detector (Chrome/Android, Edge) is fast and free; elsewhere —
// notably iOS Safari — fall back to jsQR, loaded only when the scanner opens.
interface NativeDetector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
interface NativeDetectorCtor {
  new (opts: { formats: string[] }): NativeDetector;
  getSupportedFormats?(): Promise<string[]>;
}

/** Frames are scaled to at most this many pixels per side before jsQR runs. */
const MAX_SIDE = 640;
const SCAN_EVERY_MS = 200;

async function makeDecoder(): Promise<{ decode: Decode; release: () => void }> {
  const Native = (window as unknown as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats?.().catch((): string[] => []))?.includes("qr_code")) {
    const d = new Native({ formats: ["qr_code"] });
    return { decode: async (v) => (await d.detect(v))[0]?.rawValue ?? null, release: () => {} };
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  return {
    decode: async (v) => {
      if (!v.videoWidth) return null;
      const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
      const w = (canvas.width = Math.round(v.videoWidth * scale));
      const h = (canvas.height = Math.round(v.videoHeight * scale));
      ctx.drawImage(v, 0, 0, w, h);
      return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" })?.data ?? null;
    },
    // iOS keeps canvas memory until the element is shrunk.
    release: () => void (canvas.width = canvas.height = 0),
  };
}

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "ไม่ได้รับอนุญาตให้ใช้กล้อง — อนุญาตการใช้กล้องในการตั้งค่าเบราว์เซอร์แล้วลองใหม่";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "ไม่พบกล้องบนอุปกรณ์นี้";
  if (name === "NotReadableError") return "กล้องถูกใช้งานโดยแอปอื่นอยู่ — ปิดแอปนั้นแล้วลองใหม่";
  return "เปิดกล้องไม่สำเร็จ";
}

function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let release = () => {};

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("เบราว์เซอร์นี้ใช้กล้องไม่ได้ (ต้องเปิดเว็บผ่าน HTTPS)");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (e) {
        if (!stopped) setError(cameraError(e));
        return;
      }
      const video = videoRef.current;
      if (stopped || !video) return stream.getTracks().forEach((t) => t.stop());
      video.srcObject = stream;
      await video.play().catch(() => {});
      const dec = await makeDecoder();
      release = dec.release;
      if (stopped) return release();
      setReady(true);

      const tick = async () => {
        if (stopped) return;
        try {
          const text = await dec.decode(video);
          if (text) {
            const code = codeFromQr(text);
            if (code) {
              stopped = true;
              navigator.vibrate?.(80);
              onCodeRef.current(code);
              return;
            }
            setHint("QR นี้ไม่ใช่ป้ายครุภัณฑ์ของระบบ");
          }
        } catch {
          // a dropped frame — try the next one
        }
        timer = setTimeout(tick, SCAN_EVERY_MS);
      };
      tick();
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      release();
    };
  }, []);

  if (error)
    return (
      <div className="alert alert-warning mb-0">
        <i className="bi bi-camera-video-off me-2" />
        {error}
      </div>
    );
  return (
    <>
      <div className="qr-scan-frame position-relative rounded-3 overflow-hidden bg-dark">
        <video ref={videoRef} className="w-100 h-100" style={{ objectFit: "cover" }} playsInline muted autoPlay />
        <div className="qr-scan-target" aria-hidden />
        {!ready && (
          <div className="position-absolute top-50 start-50 translate-middle text-white">
            <span className="spinner-border" aria-label="กำลังเปิดกล้อง" />
          </div>
        )}
      </div>
      <div className={`small mt-2 text-center ${hint ? "text-danger" : "text-secondary"}`} role="status">
        {hint ?? "เล็งกล้องไปที่ QR บนป้ายครุภัณฑ์"}
      </div>
    </>
  );
}

/**
 * "Scan the QR label with the camera" button. On a valid label it navigates to
 * `hrefPrefix + code` — e.g. "/verify/" (public check) or "?code=" (the staff
 * lookup on the current page). Only our own verification codes are accepted.
 */
export function QrScanButton({
  hrefPrefix,
  label = "สแกน QR ด้วยกล้อง",
  className = "btn btn-outline-primary",
}: {
  hrefPrefix: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();

  const go = (code: string) => {
    setOpen(false);
    const href = `${hrefPrefix}${encodeURIComponent(code)}`;
    router.push(href.startsWith("?") ? `${path}${href}` : href);
  };

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <i className="bi bi-qr-code-scan me-2" />
        {label}
      </button>
      <Modal show={open} onHide={() => setOpen(false)} centered fullscreen="sm-down">
        <Modal.Header closeButton>
          <Modal.Title as="h5">
            <i className="bi bi-qr-code-scan me-2" />
            สแกน QR ครุภัณฑ์
          </Modal.Title>
        </Modal.Header>
        {/* Mounted only while open, so the camera is released as soon as it closes. */}
        <Modal.Body>{open && <Scanner onCode={go} />}</Modal.Body>
      </Modal>
    </>
  );
}
