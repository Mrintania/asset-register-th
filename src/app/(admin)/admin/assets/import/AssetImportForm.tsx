"use client";

import type { AssetStatus } from "@prisma/client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useTerms } from "@/components/ui/TermsProvider";
import { useToast } from "@/components/ui/ToastProvider";
import { money, thaiDate } from "@/lib/thai-date";
import { importAssetsAction, type AssetImportResponse } from "./actions";

const num = (n: number) => n.toLocaleString("th-TH");

function Unknown({ label, names, href }: { label: string; names: string[]; href: string }) {
  if (!names.length) return null;
  return (
    <div className="alert alert-warning small">
      <strong>
        ไม่พบ{label}ในระบบ {num(names.length)} ชื่อ:
      </strong>{" "}
      {names.join(", ")}
      <div>
        แก้ชื่อในไฟล์ให้ตรง หรือให้ผู้มีสิทธิ์เพิ่มที่<Link href={href}>หน้า{label}</Link>ก่อน
      </div>
    </div>
  );
}

export function AssetImportForm() {
  const t = useTerms();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<AssetImportResponse | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();

  const run = (mode: "check" | "import") => {
    if (!file) return;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("mode", mode);
    start(async () => {
      try {
        const r = await importAssetsAction(fd);
        setResult(r);
        toast(r.message, r.ok ? "success" : "danger");
        if (r.ok && r.data?.imported) {
          setFile(null);
          if (input.current) input.current.value = "";
        }
      } catch {
        // Also when the file was edited after being chosen: the browser then refuses to read it.
        toast("ส่งไฟล์ไม่สำเร็จ ถ้าเพิ่งแก้ไฟล์ กรุณาเลือกไฟล์อีกครั้ง", "danger");
      }
    });
  };

  const d = result?.data;
  const checked = !!result?.ok && !d?.imported;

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
        <div className="d-flex flex-wrap gap-2">
          <button type="button" className="btn btn-outline-primary" onClick={() => run("check")} disabled={!file || pending}>
            {pending ? <span className="spinner-border spinner-border-sm me-2" aria-hidden /> : <i className="bi bi-search me-2" />}
            ตรวจสอบไฟล์
          </button>
          <button type="button" className="btn btn-primary" onClick={() => run("import")} disabled={!checked || pending}>
            <i className="bi bi-cloud-arrow-up me-2" />
            นำเข้า {checked && d ? `${num(d.total)} รายการ` : ""}
          </button>
        </div>
      </div>

      {result && (
        <div className="card-body border-top">
          <div className={`alert ${result.ok ? "alert-success" : "alert-danger"} small`} role="status">
            {result.message}
            {result.ok && d && <> · มูลค่ารวม {money(d.value)} บาท</>}
            {d?.imported && (
              <>
                {" "}
                · <Link href="/admin/assets">ดูทะเบียน</Link>
              </>
            )}
          </div>
          {d && (
            <>
              <Unknown label="หมวดหมู่" names={d.unknownCategories} href="/admin/categories" />
              <Unknown label={t.section} names={d.unknownSections} href="/admin/sections" />
              {d.ignored.length > 0 && (
                <div className="alert alert-info small">
                  คอลัมน์ที่ไม่ได้นำเข้า เพราะไม่ตรงกับหัวคอลัมน์ของระบบ: <strong>{d.ignored.join(", ")}</strong>
                </div>
              )}
              {d.issues.length > 0 && (
                <div className="table-responsive mb-3">
                  <table className="table table-sm small">
                    <thead className="table-light">
                      <tr>
                        <th>แถว</th>
                        <th>ชื่อครุภัณฑ์</th>
                        <th>ข้อผิดพลาด</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.issues.map((i) => (
                        <tr key={i.line} className="table-danger">
                          <td>{i.line}</td>
                          <td>{i.name}</td>
                          <td>{i.errors.join(" · ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {d.issueCount > d.issues.length && (
                    <div className="small text-secondary">
                      แสดง {num(d.issues.length)} จาก {num(d.issueCount)} แถวที่ผิด
                    </div>
                  )}
                </div>
              )}
              {d.preview.length > 0 && (
                <div className="table-responsive">
                  <table className="table table-sm small">
                    <caption>
                      ตัวอย่าง {num(d.preview.length)} แถวแรกที่อ่านได้ จากทั้งหมด {num(d.total)}
                    </caption>
                    <thead className="table-light">
                      <tr>
                        <th>แถว</th>
                        <th>{t.assetCode} / รายการ</th>
                        <th>หมวดหมู่ / {t.section}</th>
                        <th>ได้มา</th>
                        <th className="text-end">ราคา</th>
                        <th>สถานะ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.preview.map((r) => (
                        <tr key={r.line}>
                          <td>{r.line}</td>
                          <td>
                            {r.name}
                            <div className="text-secondary">{r.code || "(ระบบออกเลขให้)"}</div>
                          </td>
                          <td>
                            {r.category}
                            <div className="text-secondary">{r.section}</div>
                          </td>
                          <td className="text-nowrap">
                            {thaiDate(r.date)}
                            {r.fiscalYear && <div className="text-secondary">งบ {r.fiscalYear}</div>}
                          </td>
                          <td className="text-end">{money(r.price)}</td>
                          <td>
                            <StatusBadge status={r.status as AssetStatus} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
