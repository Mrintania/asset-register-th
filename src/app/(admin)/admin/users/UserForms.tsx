"use client";

import { useTerms } from "@/components/ui/TermsProvider";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { NewPasswordFields } from "@/components/ui/NewPasswordFields";
import { ROLES } from "@/lib/labels";
import { roleLabel } from "@/lib/terms";
import { CopyField } from "@/components/ui/CopyField";
import { createUser, resetPassword, updateUser, type PasswordLink } from "./actions";
import { LinkNote } from "./PasswordLink";

export interface UserValues {
  id: string;
  username: string;
  displayName: string;
  rank: string | null;
  position: string | null;
  email: string | null;
  role: string;
  sectionId: string | null;
  isActive: boolean;
  hasPassword: boolean;
}

export type SectionOption = { id: string; locationName: string };

function ProfileFields({ v, sections }: { v: UserValues | null; sections: SectionOption[] }) {
  const t = useTerms();
  const [role, setRole] = useState(v?.role ?? "STAFF");
  return (
    <>
      <div className="row gx-2">
        <Field name="rank" label="ยศ/คำนำหน้า" className="col-4">
          <input id="rank" name="rank" className="form-control" defaultValue={v?.rank ?? ""} />
        </Field>
        <Field name="displayName" label="ชื่อ สกุล" required className="col-8">
          <input id="displayName" name="displayName" className="form-control" defaultValue={v?.displayName ?? ""} />
        </Field>
      </div>
      <Field name="position" label="ตำแหน่ง">
        <input id="position" name="position" className="form-control" defaultValue={v?.position ?? ""} />
      </Field>
      <Field name="email" label="อีเมล" hint="ใช้รับลิงก์ตั้งรหัสผ่าน/รหัส OTP และเข้าสู่ระบบด้วย Google (ถ้าเป็นอีเมลของหน่วยงาน)">
        <input id="email" name="email" type="email" className="form-control" autoComplete="off" defaultValue={v?.email ?? ""} />
      </Field>
      <Field name="role" label="บทบาท">
        <select id="role" name="role" className="form-select" value={role} onChange={(e) => setRole(e.target.value)}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {roleLabel(r, t)}
            </option>
          ))}
        </select>
      </Field>
      {role === "SECTION" && (
        <Field name="sectionId" label={`${t.section}ที่ดูแล`} hint={`เห็นและจัดการได้เฉพาะครุภัณฑ์ของ${t.section}นี้ · เว้นว่าง = ยังไม่เห็นข้อมูลใด`}>
          <select id="sectionId" name="sectionId" className="form-select" defaultValue={v?.sectionId ?? ""}>
            <option value="">— ยังไม่กำหนด —</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.locationName}
              </option>
            ))}
          </select>
        </Field>
      )}
    </>
  );
}

export function NewUserForm({ sections, mailReady }: { sections: SectionOption[]; mailReady: boolean }) {
  const [invite, setInvite] = useState(mailReady);
  const [link, setLink] = useState<PasswordLink | null>(null);
  const router = useRouter();
  return (
    <ActionForm
      action={createUser}
      resetOnSuccess
      onSuccess={(r) => {
        setLink((r.ok && (r.data as PasswordLink | undefined)) || null);
        router.refresh();
      }}
    >
      {link && (
        <div className="alert alert-success">
          <div className="fw-medium mb-2">ลิงก์ตั้งรหัสผ่านของ {link.username}</div>
          <CopyField key={link.url} value={link.url} label={`ลิงก์ตั้งรหัสผ่านของ ${link.username}`} />
          <LinkNote hours={link.hours} />
        </div>
      )}
      <Field name="username" label="ชื่อผู้ใช้ (สำหรับเข้าสู่ระบบ)" required>
        <input id="username" name="username" className="form-control" autoComplete="off" />
      </Field>
      <ProfileFields v={null} sections={sections} />
      {mailReady && (
        <div className="form-check mb-3">
          <input
            className="form-check-input"
            type="checkbox"
            id="sendInvite"
            name="sendInvite"
            checked={invite}
            onChange={(e) => setInvite(e.target.checked)}
          />
          <label className="form-check-label" htmlFor="sendInvite">
            ส่งอีเมลเชิญให้ผู้ใช้ตั้งรหัสผ่านเอง
          </label>
          <div className="form-text">แนะนำ — ผู้ดูแลระบบไม่ต้องรู้รหัสผ่านของผู้ใช้</div>
        </div>
      )}
      {!invite && <NewPasswordFields label="รหัสผ่านเริ่มต้น" />}
      {!invite && <div className="form-text mt-n2 mb-3">เว้นว่างได้ (แนะนำ) — ระบบจะให้ลิงก์สำหรับคัดลอกส่งให้ผู้ใช้ตั้งรหัสผ่านเอง</div>}
      <SubmitButton icon="bi-person-plus">เพิ่มผู้ใช้</SubmitButton>
    </ActionForm>
  );
}

export function EditUserForm({ v, sections }: { v: UserValues; sections: SectionOption[] }) {
  return (
    <>
      <ActionForm action={updateUser.bind(null, v.id)} successRedirect="/admin/users">
        <div className="mb-3">
          <span className="text-secondary small">ชื่อผู้ใช้</span>
          <div className="fw-medium">{v.username}</div>
        </div>
        <ProfileFields v={v} sections={sections} />
        <div className="form-check form-switch mb-3">
          <input
            className="form-check-input"
            type="checkbox"
            role="switch"
            id="isActive"
            name="isActive"
            defaultChecked={v.isActive}
          />
          <label className="form-check-label" htmlFor="isActive">
            เปิดใช้งานบัญชี
          </label>
          {!v.hasPassword && (
            <div className="small text-secondary">ยังไม่มีรหัสผ่าน — เปิดใช้งานแล้วกด “คัดลอกลิงก์ตั้งรหัสผ่าน” ในรายการ หรือตั้งรหัสผ่านให้ด้านล่าง</div>
          )}
        </div>
        <div className="d-flex gap-2">
          <SubmitButton icon="bi-save">บันทึก</SubmitButton>
          <Link href="/admin/users" className="btn btn-light">
            ยกเลิก
          </Link>
        </div>
      </ActionForm>
      <hr />
      <ActionForm action={resetPassword.bind(null, v.id)} resetOnSuccess>
        <NewPasswordFields label="ตั้งรหัสผ่านใหม่" />
        <SubmitButton variant="outline-danger" icon="bi-key">
          ตั้งรหัสผ่านใหม่
        </SubmitButton>
      </ActionForm>
    </>
  );
}
