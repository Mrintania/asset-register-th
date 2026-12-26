"use client";

import { useRouter } from "next/navigation";
import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import {
  MAINTENANCE_STATUSES,
  MAINTENANCE_STATUS_LABEL,
  MAINTENANCE_TYPES,
  MAINTENANCE_TYPE_LABEL,
} from "@/lib/labels";
import { createMaintenance, updateMaintenance } from "./actions";

export interface MaintenanceValues {
  id: string;
  type: string;
  detail: string;
  cost: string;
  vendor: string | null;
  startDate: string;
  endDate: string;
  status: string;
  note: string | null;
}

export function MaintenanceForm({ assetId, value }: { assetId: string; value: MaintenanceValues | null }) {
  const router = useRouter();
  const action = value ? updateMaintenance.bind(null, value.id) : createMaintenance.bind(null, assetId);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ActionForm action={action} onSuccess={() => router.push(`/admin/assets/${assetId}`)}>
      <div className="row gx-3">
        <Field name="type" label="ประเภทงาน" className="col-md-6">
          <select id="type" name="type" className="form-select" defaultValue={value?.type ?? "CORRECTIVE"}>
            {MAINTENANCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {MAINTENANCE_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field name="status" label="สถานะงาน" className="col-md-6">
          <select id="status" name="status" className="form-select" defaultValue={value?.status ?? "PENDING"}>
            {MAINTENANCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {MAINTENANCE_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field name="detail" label="รายละเอียดอาการ / ความเสียหาย" required className="col-12">
          <textarea id="detail" name="detail" className="form-control" rows={3} defaultValue={value?.detail ?? ""} />
        </Field>
        <Field name="vendor" label="ร้านค้า / บริษัทผู้ซ่อม" className="col-md-6">
          <input id="vendor" name="vendor" className="form-control" defaultValue={value?.vendor ?? ""} />
        </Field>
        <Field name="cost" label="ค่าใช้จ่าย (บาท)" className="col-md-6">
          <input
            id="cost"
            name="cost"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            className="form-control"
            defaultValue={value?.cost ?? "0"}
          />
        </Field>
        <Field name="startDate" label="วันที่เริ่มซ่อม" className="col-md-6">
          <input id="startDate" name="startDate" type="date" className="form-control" defaultValue={value?.startDate ?? today} />
        </Field>
        <Field name="endDate" label="วันที่ซ่อมเสร็จ" className="col-md-6" hint="เว้นว่างได้ ระบบใส่วันนี้ให้เมื่อปิดงาน">
          <input id="endDate" name="endDate" type="date" className="form-control" defaultValue={value?.endDate ?? ""} />
        </Field>
        <Field name="note" label="หมายเหตุ" className="col-12">
          <input id="note" name="note" className="form-control" defaultValue={value?.note ?? ""} />
        </Field>
      </div>
      <div className="alert alert-light border small">
        <i className="bi bi-info-circle me-1" />
        งานที่ยังเปิดอยู่จะเปลี่ยนสถานะครุภัณฑ์เป็น “อยู่ระหว่างซ่อม” · ปิดงาน “ซ่อมเสร็จ” → กลับเป็น “ใช้งานปกติ” · “ไม่สามารถซ่อมได้” → “ชำรุด”
      </div>
      <SubmitButton icon="bi-save">{value ? "บันทึกการแก้ไข" : "บันทึกงานซ่อม"}</SubmitButton>
    </ActionForm>
  );
}
