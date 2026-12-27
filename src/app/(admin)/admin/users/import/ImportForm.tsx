"use client";

import { useTerms } from "@/components/ui/TermsProvider";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { roleLabel } from "@/lib/terms";
import { useToast } from "@/components/ui/ToastProvider";
import type { Role } from "@prisma/client";
import { CopyField } from "@/components/ui/CopyField";
import { LinkNote } from "../PasswordLink";
import { importUsersAction, type ImportResult } from "./actions";

export function ImportForm({ mailReady }: { mailReady: boolean }) {
  const t = useTerms();
  const [file, setFile] = useState<File | null>(null);
  const [invite, setInvite] = useState(mailReady);
  const [result, setResult] = useState<{ ok: boolean; message: string; data?: ImportResult } | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  const run = (mode: "check" | "import") => {
    if (!file) return toast("กรุณาเลือกไฟล์ CSV", "danger");
    const fd = new FormData();
    fd.set("file", file);
    fd.set("mode", mode);
    if (invite) fd.set("sendInvite", "on");
    start(async () => {
      try {
        const r = await importUsersAction(fd);
        setResult(r);
        toast(r.message, r.ok ? "success" : "danger");
        if (r.ok && r.data?.imported) {
          setFile(null);
          if (input.current) input.current.value = "";
          router.refresh();
        }
      } catch {
        toast("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่", "danger");
      }
    });
  };

  const checked = result?.ok && !result.data?.imported;
  const issues = result?.data?.issues ?? [];
  const rows = result?.data?.rows ?? [];
  const links = result?.data?.links ?? [];

  return (
    <div className="card">
      <div className="card-body">
        <label htmlFor="file" className="form-label">
          ไฟล์ CSV
        </label>
        <input
          ref={input}
          id="file"
          type="file"
          accept=".csv,text/csv"
          className="form-control mb-3"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setResult(null);
          }}
          disabled={pending}
        />
        <div className="form-check mb-3">
          <input
            className="form-check-input"
            type="checkbox"
            id="sendInvite"
            checked={invite && mailReady}
            disabled={!mailReady || pending}
            onChange={(e) => setInvite(e.target.checked)}
          />
          <label className="form-check-label" htmlFor="sendInvite">
            ส่งอีเมลเชิญให้ผู้ใช้ตั้งรหัสผ่าน (ลิงก์ใช้ได้ 72 ชั่วโมง)
          </label>
          {!mailReady && <div className="form-text text-warning-emphasis">ระบบยังไม่ได้ตั้งค่าอีเมล — หลังนำเข้าจะมีลิงก์ตั้งรหัสผ่านของทุกคนให้คัดลอกไปส่งเอง</div>}
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button type="button" className="btn btn-outline-primary" onClick={() => run("check")} disabled={!file || pending}>
            {pending ? <span className="spinner-border spinner-border-sm me-2" aria-hidden /> : <i className="bi bi-search me-2" />}
            ตรวจสอบไฟล์
          </button>
          <button type="button" className="btn btn-primary" onClick={() => run("import")} disabled={!checked || pending}>
            <i className="bi bi-cloud-arrow-up me-2" />
            นำเข้า {checked ? `${rows.length} คน` : ""}
          </button>
        </div>
      </div>

      {result && (
        <div className="card-body border-top">
          <div className={`alert ${result.ok ? "alert-success" : "alert-danger"} small`}>{result.message}</div>
          {links.length > 0 && (
            <div className="alert alert-warning">
              <div className="fw-medium mb-2">ลิงก์ตั้งรหัสผ่าน {links.length} คน — แสดงครั้งเดียว คัดลอกก่อนออกจากหน้านี้</div>
              <CopyField
                rows={Math.min(links.length + 1, 12)}
                label="ลิงก์ตั้งรหัสผ่านทุกคน"
                value={links.map((l) => [l.username, l.name, l.url].join("\t")).join("\n")}
              />
              <LinkNote hours={result.data?.hours ?? 0} />
              <div className="small text-secondary">วางลงใน Excel ได้เป็น 3 คอลัมน์ · ส่งให้แต่ละคนเฉพาะลิงก์ของตนเอง</div>
            </div>
          )}
          {issues.length > 0 && (
            <div className="table-responsive mb-3">
              <table className="table table-sm small">
                <thead className="table-light">
                  <tr>
                    <th>แถว</th>
                    <th>ชื่อผู้ใช้</th>
                    <th>ข้อผิดพลาด</th>
                  </tr>
                </thead>
                <tbody>
                  {issues.map((i) => (
                    <tr key={i.line} className="table-danger">
                      <td>{i.line}</td>
                      <td>{i.username}</td>
                      <td>{i.errors.join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > 0 && (
            <div className="table-responsive">
              <table className="table table-sm small">
                <thead className="table-light">
                  <tr>
                    <th>แถว</th>
                    <th>ชื่อผู้ใช้</th>
                    <th>ชื่อ</th>
                    <th>อีเมล</th>
                    <th>บทบาท</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line}>
                      <td>{r.line}</td>
                      <td>{r.username}</td>
                      <td>{r.name}</td>
                      <td className="text-break">{r.email ?? "-"}</td>
                      <td>
                        {roleLabel(r.role as Role, t)}
                        {r.section && <div className="text-secondary">{r.section}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
