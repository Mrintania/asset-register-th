"use client";

import { ActionForm, Field, SubmitButton } from "@/components/ui/ActionForm";
import { ConfirmAction } from "@/components/ui/ConfirmAction";
import { OrgLogo } from "@/components/ui/OrgLogo";
import { removeLogoAction, uploadLogoAction } from "./actions";

export function LogoForm({ logo, custom }: { logo: string; custom: boolean }) {
  return (
    <div className="card mb-4">
      <div className="card-header fw-medium">ตราหน่วยงาน</div>
      <div className="card-body">
        <div className="text-center mb-3">
          <OrgLogo src={logo} size={112} />
        </div>
        <ActionForm action={uploadLogoAction} resetOnSuccess>
          <Field name="logo" label="เลือกไฟล์ตรา" hint="PNG พื้นหลังโปร่งใสจะสวยที่สุด · รองรับ JPG, PNG, WEBP ไม่เกิน 10 MB">
            <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="form-control" />
          </Field>
          <SubmitButton icon="bi-upload">อัปโหลดตรา</SubmitButton>
        </ActionForm>
        {custom && (
          <div className="mt-3">
            <ConfirmAction
              action={removeLogoAction}
              label="ใช้ไอคอนกลาง"
              icon="bi-arrow-counterclockwise"
              variant="outline-secondary"
              title="เลิกใช้ตราหน่วยงาน"
              body="ระบบจะลบไฟล์ตราปัจจุบันและแสดงไอคอนกลางแทนทุกหน้า"
            />
          </div>
        )}
      </div>
    </div>
  );
}
