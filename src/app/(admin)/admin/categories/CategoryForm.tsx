"use client";

import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { saveCategory } from "./actions";

export interface CategoryValues {
  id: string;
  categoryName: string;
  code: string | null;
  icon: string;
  color: string;
  note: string | null;
  isPublic: boolean;
}

export function CategoryForm({ value }: { value: CategoryValues | null }) {
  return (
    <ActionForm
      key={value?.id ?? "new"}
      action={saveCategory.bind(null, value?.id ?? null)}
      resetOnSuccess={!value}
      successRedirect={value ? "/admin/categories" : undefined}
    >
      <Field name="categoryName" label="ชื่อหมวดหมู่" required>
        <input id="categoryName" name="categoryName" className="form-control" defaultValue={value?.categoryName} />
      </Field>
      <div className="row g-2">
        <Field name="icon" label="ไอคอน (Emoji)" required className="col-6">
          <input id="icon" name="icon" className="form-control" defaultValue={value?.icon ?? "📦"} maxLength={16} />
        </Field>
        <Field name="color" label="สีประจำหมวด" className="col-6">
          <input
            id="color"
            name="color"
            type="color"
            className="form-control form-control-color w-100"
            defaultValue={value?.color ?? "#1d3f72"}
          />
        </Field>
      </div>
      <Field name="code" label="รหัสหมวด" hint="ไม่บังคับ เช่น 7440">
        <input id="code" name="code" className="form-control" defaultValue={value?.code ?? ""} />
      </Field>
      <div className="form-check form-switch mb-3">
        <input
          className="form-check-input"
          type="checkbox"
          role="switch"
          id="isPublic"
          name="isPublic"
          defaultChecked={value?.isPublic ?? true}
        />
        <label className="form-check-label" htmlFor="isPublic">
          แสดงในหน้า Public Portal
        </label>
        <div className="form-text">ปิดสำหรับหมวดที่ห้ามเปิดเผย เช่น อุปกรณ์รักษาความปลอดภัย — ครุภัณฑ์ในหมวดจะเห็นเฉพาะผู้เข้าสู่ระบบ</div>
      </div>
      <Field name="note" label="หมายเหตุ">
        <textarea id="note" name="note" className="form-control" rows={2} defaultValue={value?.note ?? ""} />
      </Field>
      <div className="d-flex gap-2">
        <SubmitButton icon="bi-save">{value ? "บันทึกการแก้ไข" : "เพิ่มหมวดหมู่"}</SubmitButton>
        {value && (
          <Link href="/admin/categories" className="btn btn-light">
            ยกเลิก
          </Link>
        )}
      </div>
    </ActionForm>
  );
}
