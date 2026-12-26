"use client";

import { useTerms } from "@/components/ui/TermsProvider";
import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { personName } from "@/lib/labels";
import { saveSection } from "./actions";

export interface SectionValues {
  id: string;
  locationName: string;
  code: string | null;
  building: string | null;
  room: string | null;
  note: string | null;
  members: SectionMember[];
}

export interface SectionMember {
  id: string;
  username: string;
  displayName: string;
  rank: string | null;
  isActive: boolean;
}

/** SECTION-role users offered as "ผู้ดูแลแผนก", with the section each is in now. */
export interface SectionUserOption extends SectionMember {
  sectionId: string | null;
  sectionName: string | null;
}

function ManagerPicker({ value, users }: { value: SectionValues | null; users: SectionUserOption[] }) {
  const t = useTerms();
  return (
    <fieldset className="mb-3">
      <legend className="form-label fs-6 mb-1">ผู้ดูแล{t.section}</legend>
      {/* Tells the server this list was shown, so all-unticked means "remove all". */}
      <input type="hidden" name="managersSubmitted" value="1" />
      {users.length === 0 ? (
        <div className="small text-secondary">
          ยังไม่มีผู้ใช้บทบาท “เจ้าหน้าที่{t.section}” — เพิ่มได้ที่หน้า <Link href="/admin/users">ผู้ใช้งาน</Link>
        </div>
      ) : (
        <div className="border rounded p-2" style={{ maxHeight: 220, overflowY: "auto" }}>
          {users.map((u) => {
            const elsewhere = u.sectionId && u.sectionId !== value?.id;
            return (
              <div className="form-check" key={u.id}>
                <input
                  className="form-check-input"
                  type="checkbox"
                  name="managers"
                  value={u.id}
                  id={`mgr-${u.id}`}
                  defaultChecked={!!value && u.sectionId === value.id}
                />
                <label className="form-check-label small" htmlFor={`mgr-${u.id}`}>
                  {personName(u)} <span className="text-secondary">({u.username})</span>
                  {!u.isActive && <span className="badge text-bg-secondary ms-1">ระงับ</span>}
                  {elsewhere && <div className="text-warning-emphasis">ปัจจุบันดูแล: {u.sectionName} — เลือกแล้วจะย้ายมา{t.section}นี้</div>}
                </label>
              </div>
            );
          })}
        </div>
      )}
      <div className="form-text">ผู้ใช้ที่เลือกจะเห็นและจัดการได้เฉพาะครุภัณฑ์ของ{t.section}นี้</div>
    </fieldset>
  );
}

export function SectionForm({
  value,
  sectionUsers,
}: {
  value: SectionValues | null;
  /** null → the viewer may not assign users (not `user:manage`); list is read-only. */
  sectionUsers: SectionUserOption[] | null;
}) {
  const t = useTerms();
  return (
    <ActionForm
      key={value?.id ?? "new"}
      action={saveSection.bind(null, value?.id ?? null)}
      resetOnSuccess={!value}
      successRedirect={value ? "/admin/sections" : undefined}
    >
      <Field name="locationName" label={`ชื่อ${t.section}`} required>
        <input id="locationName" name="locationName" className="form-control" defaultValue={value?.locationName} />
      </Field>
      <div className="row g-2">
        <Field name="building" label="อาคาร" className="col-6">
          <input id="building" name="building" className="form-control" defaultValue={value?.building ?? ""} />
        </Field>
        <Field name="room" label="ห้อง" className="col-6">
          <input id="room" name="room" className="form-control" defaultValue={value?.room ?? ""} />
        </Field>
      </div>
      {sectionUsers ? (
        <ManagerPicker value={value} users={sectionUsers} />
      ) : (
        <div className="mb-3">
          <div className="form-label mb-1">ผู้ดูแล{t.section}</div>
          <div className="small">{value?.members.map(personName).join(", ") || "-"}</div>
          <div className="form-text">กำหนดได้โดยผู้ดูแลระบบเท่านั้น</div>
        </div>
      )}
      <Field name="code" label={`รหัส${t.section}`} hint="ไม่บังคับ — ใช้ประกอบเลขครุภัณฑ์ได้">
        <input id="code" name="code" className="form-control" defaultValue={value?.code ?? ""} />
      </Field>
      <Field name="note" label="หมายเหตุ">
        <textarea id="note" name="note" className="form-control" rows={2} defaultValue={value?.note ?? ""} />
      </Field>
      <div className="d-flex gap-2">
        <SubmitButton icon="bi-save">{value ? "บันทึกการแก้ไข" : `เพิ่ม${t.section}`}</SubmitButton>
        {value && (
          <Link href="/admin/sections" className="btn btn-light">
            ยกเลิก
          </Link>
        )}
      </div>
    </ActionForm>
  );
}
