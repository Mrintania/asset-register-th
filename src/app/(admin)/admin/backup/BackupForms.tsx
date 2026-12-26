"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { LoadingOverlay } from "@/components/ui/LoadingOverlay";
import { useToast } from "@/components/ui/ToastProvider";
import { createBackupAction, saveScheduleAction } from "./actions";

export function CreateBackupForm() {
  return (
    <ActionForm action={createBackupAction} overlay="กำลังสร้างไฟล์สำรอง...">
      <div className="form-check mb-3">
        <input className="form-check-input" type="checkbox" id="includeFiles" name="includeFiles" defaultChecked />
        <label className="form-check-label" htmlFor="includeFiles">
          รวมรูปภาพครุภัณฑ์
        </label>
        <div className="form-text">ไฟล์จะใหญ่ขึ้นตามจำนวนรูป — ไม่รวมรูป = สำรองเฉพาะฐานข้อมูล</div>
      </div>
      <SubmitButton icon="bi-database-down">สร้างไฟล์สำรองตอนนี้</SubmitButton>
    </ActionForm>
  );
}

export function UploadBackupForm({ maxMb }: { maxMb: number }) {
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || pending) return;
    if (!file.name.endsWith(".tar.gz")) return toast("กรุณาเลือกไฟล์สำรองของระบบ (.tar.gz)", "danger");
    if (file.size > maxMb * 1024 * 1024) return toast(`ไฟล์ใหญ่เกิน ${maxMb} MB`, "danger");
    setPending(true);
    try {
      const res = await fetch("/api/backups/upload", {
        method: "POST",
        body: file,
        headers: { "Content-Type": "application/gzip" },
      });
      const r = (await res.json().catch(() => null)) as { ok: boolean; message: string } | null;
      const message =
        r?.message ??
        (res.status === 413 ? "ไฟล์ใหญ่เกินที่เซิร์ฟเวอร์รับได้ — ดูวิธีนำไฟล์ขึ้นเซิร์ฟเวอร์โดยตรงด้านล่าง" : `อัปโหลดไม่สำเร็จ (${res.status})`);
      toast(message, r?.ok ? "success" : "danger");
      if (r?.ok) {
        setFile(null);
        if (input.current) input.current.value = "";
        router.refresh();
      }
    } catch {
      toast("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่", "danger");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-busy={pending}>
      <div className="mb-3">
        <label htmlFor="backupFile" className="form-label">
          ไฟล์สำรอง (.tar.gz)
        </label>
        <input
          ref={input}
          id="backupFile"
          type="file"
          accept=".gz,application/gzip"
          className="form-control"
          disabled={pending}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <div className="form-text">ระบบตรวจสอบไฟล์ก่อน แล้วเพิ่มเข้ารายการ — ยังไม่เปลี่ยนข้อมูลจนกว่าจะกด “กู้คืน”</div>
      </div>
      <button type="submit" className="btn btn-outline-primary" disabled={!file || pending}>
        {pending ? <span className="spinner-border spinner-border-sm me-2" aria-hidden /> : <i className="bi bi-cloud-arrow-up me-2" />}
        อัปโหลดไฟล์สำรอง
      </button>
      <LoadingOverlay show={pending} text="กำลังอัปโหลดและตรวจสอบไฟล์..." />
    </form>
  );
}

export function ScheduleForm({ s }: { s: { enabled: boolean; hour: number; keepDays: number; includeFiles: boolean } }) {
  return (
    <ActionForm action={saveScheduleAction}>
      <div className="form-check form-switch mb-3">
        <input className="form-check-input" type="checkbox" role="switch" id="enabled" name="enabled" defaultChecked={s.enabled} />
        <label className="form-check-label" htmlFor="enabled">
          สำรองข้อมูลอัตโนมัติทุกวัน
        </label>
      </div>
      <div className="row gx-2">
        <Field name="hour" label="เวลา" className="col-6">
          <select id="hour" name="hour" className="form-select" defaultValue={s.hour}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, "0")}:00 น.
              </option>
            ))}
          </select>
        </Field>
        <Field name="keepDays" label="เก็บไว้ (วัน)" className="col-6">
          <input id="keepDays" name="keepDays" type="number" min={1} max={365} className="form-control" defaultValue={s.keepDays} />
        </Field>
      </div>
      <div className="form-check mb-3">
        <input className="form-check-input" type="checkbox" id="autoIncludeFiles" name="includeFiles" defaultChecked={s.includeFiles} />
        <label className="form-check-label" htmlFor="autoIncludeFiles">
          รวมรูปภาพครุภัณฑ์
        </label>
      </div>
      <SubmitButton icon="bi-save" variant="outline-primary">
        บันทึก
      </SubmitButton>
    </ActionForm>
  );
}
