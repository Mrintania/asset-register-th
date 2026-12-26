"use client";

import { useTerms } from "@/components/ui/TermsProvider";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MovementAction } from "@prisma/client";
import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { MOVEMENT_LABEL } from "@/lib/labels";
import { recordMovement } from "./actions";

const ICON: Record<MovementAction, string> = {
  TRANSFER: "bi-arrow-left-right",
  BORROW: "bi-box-arrow-up-right",
  RETURN: "bi-box-arrow-in-down-left",
  DISPOSE: "bi-archive",
  LOST: "bi-question-octagon",
};

function nowLocal() {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

export function MovementForm({
  assetId,
  currentLocationId,
  allowed,
  locations,
}: {
  assetId: string;
  currentLocationId: string;
  allowed: MovementAction[];
  locations: { id: string; locationName: string }[];
}) {
  const [action, setAction] = useState<MovementAction>(allowed[0]);
  const router = useRouter();
  const t = useTerms();
  const needsLocation = action === "TRANSFER" || (action === "RETURN" && locations.length > 0);

  return (
    <ActionForm action={recordMovement} onSuccess={() => router.push(`/admin/assets/${assetId}`)}>
      <input type="hidden" name="assetId" value={assetId} />
      <input type="hidden" name="action" value={action} />
      <div className="mb-3">
        <div className="form-label">ประเภทรายการ</div>
        <div className="d-flex flex-wrap gap-2" role="radiogroup">
          {allowed.map((a) => (
            <button
              type="button"
              key={a}
              role="radio"
              aria-checked={action === a}
              className={`btn ${action === a ? (a === "DISPOSE" || a === "LOST" ? "btn-danger" : "btn-primary") : "btn-outline-secondary"}`}
              onClick={() => setAction(a)}
            >
              <i className={`bi ${ICON[a]} me-1`} />
              {MOVEMENT_LABEL[a]}
            </button>
          ))}
        </div>
      </div>

      {needsLocation && (
        <Field
          name="toLocationId"
          label={action === "TRANSFER" ? `${t.section}ปลายทาง` : `คืนที่${t.section}`}
          required={action === "TRANSFER"}
          hint={action === "RETURN" ? `เว้นว่าง = คืนที่${t.section}เดิม` : undefined}
        >
          <select id="toLocationId" name="toLocationId" className="form-select" defaultValue="">
            <option value="">{action === "TRANSFER" ? `— เลือก${t.section} —` : `— ${t.section}เดิม —`}</option>
            {locations
              .filter((l) => action !== "TRANSFER" || l.id !== currentLocationId)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.locationName}
                </option>
              ))}
          </select>
        </Field>
      )}

      {action === "BORROW" && (
        <div className="row gx-3">
          <Field name="borrowerName" label="ผู้ยืม (ชื่อ สกุล / หน่วย)" required className="col-md-7">
            <input id="borrowerName" name="borrowerName" className="form-control" />
          </Field>
          <Field name="dueDate" label="กำหนดคืน" className="col-md-5">
            <input id="dueDate" name="dueDate" type="date" className="form-control" />
          </Field>
        </div>
      )}

      {(action === "DISPOSE" || action === "LOST") && (
        <div className="alert alert-warning small">
          สถานะครุภัณฑ์จะเปลี่ยนเป็น “{action === "DISPOSE" ? "จำหน่ายแล้ว" : "สูญหาย"}” กรุณาระบุเลขที่หนังสืออนุมัติ/รายละเอียดในหมายเหตุ
        </div>
      )}

      <div className="row gx-3">
        <Field name="dateTime" label="วันเวลาที่ทำรายการ" className="col-md-5">
          <input id="dateTime" name="dateTime" type="datetime-local" className="form-control" defaultValue={nowLocal()} />
        </Field>
        <Field name="note" label="หมายเหตุ / เหตุผล" className="col-md-7">
          <input id="note" name="note" className="form-control" />
        </Field>
      </div>
      <SubmitButton icon="bi-check2-circle">บันทึกรายการ</SubmitButton>
    </ActionForm>
  );
}
