"use client";

import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { TERM_MAX } from "@/lib/terms";
import type { Settings } from "@/lib/settings";
import { saveSettings } from "./actions";

const text = (name: keyof Settings, label: string, s: Settings, opts: { hint?: string; col?: string; max?: number } = {}) => (
  <Field name={name} label={label} hint={opts.hint} className={opts.col ?? "col-md-6"}>
    <input id={name} name={name} className="form-control" defaultValue={s[name]} maxLength={opts.max} />
  </Field>
);

export function SettingsForm({ s }: { s: Settings }) {
  return (
    <ActionForm action={saveSettings}>
      <div className="card mb-4">
        <div className="card-header fw-medium">ข้อมูลหน่วยงาน</div>
        <div className="card-body row gx-3">
          {text("systemName", "ชื่อระบบ", s)}
          {text("organizationName", "ชื่อหน่วยงาน", s)}
          {text("organizationShort", "ชื่อย่อหน่วยงาน", s, { hint: "ใช้ในเมนูและแอป Authenticator — เว้นว่าง = ใช้ชื่อเต็ม" })}
          {text("fiscalYear", "ปีงบประมาณ (พ.ศ.) สำหรับหัวรายงาน", s, { hint: "เว้นว่าง = คำนวณจากวันที่ปัจจุบัน" })}
          {text("address", "ที่อยู่", s)}
          {text("phone", "โทรศัพท์", s)}
          {text("contactEmail", "อีเมลติดต่อ (แสดงในหน้านโยบาย)", s)}
          {text("privacyOfficer", "ผู้ประสานงานด้านข้อมูลส่วนบุคคล / DPO", s, { hint: "เช่น ชื่อ ตำแหน่ง — แสดงในนโยบายความเป็นส่วนตัว" })}
          {text("footerNote", "ข้อความท้ายเว็บ / ท้ายรายงาน", s, { col: "col-12" })}
        </div>
      </div>

      <div className="card mb-4">
        <div className="card-header fw-medium">คำที่หน่วยงานใช้เรียก</div>
        <div className="card-body row gx-3">
          {text("termAssetCode", "เลขประจำครุภัณฑ์ เรียกว่า", s, { hint: "เช่น เลขครุภัณฑ์, หมายเลขพัสดุ — ถ้าไม่ใช่ “เลขที่ใบเบิก” จะมีช่องเลขที่ใบเบิกแยกให้", max: TERM_MAX })}
          {text("termSection", "หน่วยย่อยที่ถือครุภัณฑ์ เรียกว่า", s, { hint: "เช่น แผนก, ฝ่าย, กลุ่มงาน, สาขา", max: TERM_MAX })}
          <div className="form-text mt-0">มีผลทั้งหน้าเว็บ รายงาน และไฟล์ CSV</div>
        </div>
      </div>

      <div className="card mb-4">
        <div className="card-header fw-medium">ผู้ลงนามในรายงาน</div>
        <div className="card-body row gx-3">
          {text("preparedBy", "ผู้จัดทำ (ยศ/คำนำหน้า ชื่อ สกุล)", s)}
          {text("preparedByPosition", "ตำแหน่งผู้จัดทำ", s)}
          {text("inspectedBy", "ผู้ตรวจสอบ", s)}
          {text("inspectedByPosition", "ตำแหน่งผู้ตรวจสอบ", s)}
          {text("approvedBy", "ผู้อนุมัติ", s)}
          {text("approvedByPosition", "ตำแหน่งผู้อนุมัติ", s)}
        </div>
      </div>

      <div className="card mb-4">
        <div className="card-header fw-medium">ข้อมูลที่แสดงต่อบุคคลทั่วไป (Public Portal)</div>
        <div className="card-body">
          {(
            [
              ["publicPortal", "เปิดหน้าสาธารณะ (บุคคลทั่วไปค้นหาและตรวจสอบครุภัณฑ์ได้โดยไม่ต้องเข้าสู่ระบบ)"],
              ["publicShowPrice", "แสดงราคาครุภัณฑ์"],
              ["publicShowFunding", "แสดงแหล่งเงินงบประมาณ"],
              ["publicShowSerial", "แสดงหมายเลขเครื่อง (S/N)"],
              ["publicShowResponsible", "แสดงชื่อผู้รับผิดชอบ"],
            ] as [keyof Settings, string][]
          ).map(([k, label]) => (
            <div className="form-check form-switch mb-2" key={k}>
              <input className="form-check-input" type="checkbox" role="switch" id={k} name={k} defaultChecked={s[k] === "true"} />
              <label className="form-check-label" htmlFor={k}>
                {label}
              </label>
            </div>
          ))}
          <div className="form-text">ปิดหน้าสาธารณะแล้ว ทุกหน้ารวมถึงผลสแกน QR และรูปภาพจะเห็นเฉพาะผู้เข้าสู่ระบบ · ข้อมูลที่ปิดไว้จะไม่แสดงและค้นหาไม่ได้จากหน้าสาธารณะ (เจ้าหน้าที่ที่เข้าสู่ระบบยังเห็นครบ)</div>
        </div>
      </div>
      <SubmitButton icon="bi-save">บันทึกการตั้งค่า</SubmitButton>
    </ActionForm>
  );
}
