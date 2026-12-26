"use client";

import { useTerms } from "@/components/ui/TermsProvider";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm, Field, SubmitButton, type FormResult } from "@/components/ui/ActionForm";
import { ImageCapture } from "@/components/assets/ImageCapture";
import { ASSET_CONDITIONS, ASSET_STATUSES, CONDITION_LABEL, STATUS_LABEL } from "@/lib/labels";
import { fileUrl } from "@/lib/storage-url";
import { showsRequisitionNo } from "@/lib/terms";
import { createAsset, previewNumber, updateAsset, type AssetNumberPreview } from "./actions";

export interface AssetFormValues {
  id: string;
  assetCode: string;
  requisitionNo: string | null;
  assetName: string;
  categoryId: string;
  requisitionUnit: string | null;
  locationId: string;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  acquisitionDate: string; // yyyy-mm-dd or ""
  fiscalYear: number | null;
  price: string;
  fundingSource: string | null;
  responsiblePerson: string | null;
  status: string;
  condition: string;
  note: string | null;
  imageFileName: string | null;
}

export function AssetForm({
  value,
  categories,
  locations,
  defaultFiscalYear,
  autoNumber = false,
}: {
  value: AssetFormValues | null;
  categories: { id: string; categoryName: string; icon: string; isPublic: boolean }[];
  locations: { id: string; locationName: string; building: string | null; room: string | null }[];
  defaultFiscalYear: number;
  /** New asset: leaving the number blank lets the system issue one. */
  autoNumber?: boolean;
}) {
  const router = useRouter();
  const t = useTerms();
  const [preview, setPreview] = useState<AssetNumberPreview | null>(null);
  // Category, section and fiscal year may all be part of the number.
  const refreshPreview = async (form: HTMLFormElement | null) => {
    if (!autoNumber || !form) return;
    const f = new FormData(form);
    const [c, l] = [String(f.get("categoryId") ?? ""), String(f.get("locationId") ?? "")];
    setPreview(c && l ? await previewNumber(c, l, String(f.get("fiscalYear") ?? "")).catch(() => null) : null);
  };
  const [imgBusy, setImgBusy] = useState(false);
  const action = value ? updateAsset.bind(null, value.id) : createAsset;
  const onSuccess = (r: FormResult) => {
    const id = r.ok ? (r.data as { id?: string } | undefined)?.id : undefined;
    router.push(id ? `/admin/assets/${id}` : "/admin/assets");
  };

  return (
    <ActionForm action={action} onSuccess={onSuccess} overlay="กำลังบันทึกและอัปโหลดรูปภาพ...">
      <div className="row g-4">
        <div className="col-lg-8">
          <div className="card mb-4">
            <div className="card-header fw-medium">ข้อมูลครุภัณฑ์</div>
            <div className="card-body">
              <div className="row gx-3">
                <Field
                  name="assetCode"
                  label={t.assetCode}
                  required={!autoNumber}
                  className="col-md-5"
                  hint={
                    autoNumber
                      ? (preview?.message ?? (preview?.code ? `เว้นว่าง = ระบบออกเลขให้ตอนบันทึก (ถัดไป ${preview.code})` : "เว้นว่าง = ระบบออกเลขให้ตอนบันทึก"))
                      : undefined
                  }
                >
                  <input
                    id="assetCode"
                    name="assetCode"
                    className="form-control"
                    defaultValue={value?.assetCode}
                    placeholder={autoNumber ? (preview?.code ?? "ออกเลขอัตโนมัติ") : undefined}
                    maxLength={64}
                  />
                </Field>
                <Field name="assetName" label="ชื่อครุภัณฑ์" required className="col-md-7">
                  <input id="assetName" name="assetName" className="form-control" defaultValue={value?.assetName} />
                </Field>
                <Field name="categoryId" label="หมวดหมู่" required className="col-md-4">
                  <select id="categoryId" name="categoryId" className="form-select" defaultValue={value?.categoryId ?? ""} onChange={(e) => refreshPreview(e.target.form)}>
                    <option value="" disabled>
                      — เลือกหมวดหมู่ —
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.categoryName}
                        {c.isPublic ? "" : " (ไม่แสดงสาธารณะ)"}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field name="requisitionUnit" label="หน่วยที่เบิก" className="col-md-4">
                  <input
                    id="requisitionUnit"
                    name="requisitionUnit"
                    className="form-control"
                    placeholder="เช่น สำนักงานเลขานุการ"
                    defaultValue={value?.requisitionUnit ?? ""}
                  />
                </Field>
                <Field name="locationId" label={`${t.section}ที่เบิก`} required className="col-md-4">
                  <select id="locationId" name="locationId" className="form-select" defaultValue={value?.locationId ?? ""} onChange={(e) => refreshPreview(e.target.form)}>
                    <option value="" disabled>
                      — เลือก{t.section} —
                    </option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.locationName}
                        {l.building || l.room ? ` (${[l.building, l.room].filter(Boolean).join(" ")})` : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field name="brand" label="ยี่ห้อ" className="col-md-4">
                  <input id="brand" name="brand" className="form-control" defaultValue={value?.brand ?? ""} />
                </Field>
                <Field name="model" label="รุ่น" className="col-md-4">
                  <input id="model" name="model" className="form-control" defaultValue={value?.model ?? ""} />
                </Field>
                <Field name="serialNumber" label="หมายเลขเครื่อง (S/N)" className="col-md-4">
                  <input id="serialNumber" name="serialNumber" className="form-control" defaultValue={value?.serialNumber ?? ""} />
                </Field>
                <Field name="responsiblePerson" label="ผู้รับผิดชอบ" className="col-md-6">
                  <input
                    id="responsiblePerson"
                    name="responsiblePerson"
                    className="form-control"
                    defaultValue={value?.responsiblePerson ?? ""}
                  />
                </Field>
                <Field name="status" label="สถานะ" className="col-6 col-md-3">
                  <select id="status" name="status" className="form-select" defaultValue={value?.status ?? "ACTIVE"}>
                    {ASSET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field name="condition" label="สภาพ" className="col-6 col-md-3">
                  <select id="condition" name="condition" className="form-select" defaultValue={value?.condition ?? "GOOD"}>
                    {ASSET_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {CONDITION_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field name="note" label="หมายเหตุ" className="col-12">
                  <textarea id="note" name="note" className="form-control" rows={3} defaultValue={value?.note ?? ""} />
                </Field>
              </div>
            </div>
          </div>
          <div className="card">
            <div className="card-header fw-medium">การได้มาและงบประมาณ</div>
            <div className="card-body">
              <div className="row gx-3">
                <Field name="acquisitionDate" label="วันที่ได้มา" className="col-md-4">
                  <input
                    id="acquisitionDate"
                    name="acquisitionDate"
                    type="date"
                    className="form-control"
                    defaultValue={value?.acquisitionDate ?? ""}
                  />
                </Field>
                <Field name="fiscalYear" label="ปีงบประมาณ (พ.ศ.)" className="col-md-4">
                  <input
                    id="fiscalYear"
                    name="fiscalYear"
                    type="number"
                    inputMode="numeric"
                    className="form-control"
                    defaultValue={value ? (value.fiscalYear ?? "") : defaultFiscalYear}
                    onBlur={(e) => refreshPreview(e.target.form)}
                  />
                </Field>
                <Field name="price" label="ราคาต่อหน่วย (บาท)" className="col-md-4">
                  <input
                    id="price"
                    name="price"
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    className="form-control"
                    defaultValue={value?.price ?? "0"}
                  />
                </Field>
                {showsRequisitionNo(t) && (
                  <Field name="requisitionNo" label="เลขที่ใบเบิก" hint="ซ้ำกันได้ — ใบเบิกหนึ่งใบมีได้หลายรายการ" className="col-md-6">
                    <input id="requisitionNo" name="requisitionNo" className="form-control" defaultValue={value?.requisitionNo ?? ""} maxLength={64} />
                  </Field>
                )}
                <Field name="fundingSource" label="แหล่งเงินงบประมาณ" className={showsRequisitionNo(t) ? "col-md-6" : "col-12"}>
                  <input
                    id="fundingSource"
                    name="fundingSource"
                    className="form-control"
                    placeholder="เช่น งบประมาณแผ่นดิน, เงินบำรุง"
                    defaultValue={value?.fundingSource ?? ""}
                  />
                </Field>
              </div>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card mb-4">
            <div className="card-header fw-medium">รูปภาพครุภัณฑ์</div>
            <div className="card-body">
              <ImageCapture currentUrl={fileUrl(value?.imageFileName)} onBusy={setImgBusy} />
              {value?.imageFileName && (
                <div className="form-check mt-3">
                  <input className="form-check-input" type="checkbox" id="removeImage" name="removeImage" />
                  <label className="form-check-label small" htmlFor="removeImage">
                    ลบรูปปัจจุบัน (ถ้าไม่ได้เลือกรูปใหม่)
                  </label>
                </div>
              )}
            </div>
          </div>
          <div className="d-grid gap-2">
            {imgBusy ? (
              <button type="button" className="btn btn-primary btn-lg" disabled>
                <span className="spinner-border spinner-border-sm me-2" />
                กำลังเตรียมรูป...
              </button>
            ) : (
              <SubmitButton className="btn-lg" icon="bi-save">
                {value ? "บันทึกการแก้ไข" : "บันทึกครุภัณฑ์"}
              </SubmitButton>
            )}
            <Link href={value ? `/admin/assets/${value.id}` : "/admin/assets"} className="btn btn-light">
              ยกเลิก
            </Link>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}
