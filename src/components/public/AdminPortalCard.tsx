import Link from "next/link";
import { PortalCardBody } from "@/components/public/PortalCardBody";

const FEATURES = [
  "เพิ่ม/แก้ไขทะเบียน พร้อมถ่ายรูปจากกล้อง",
  "บันทึกย้าย ยืม-คืน และซ่อมบำรุง",
  "ออกรายงาน PDF / CSV และพิมพ์ป้าย QR",
];

/**
 * SRS §5.1 admin card. Signed-out visitors go to the /login page (same entry as
 * the navbar button); with a live session it links straight to /admin.
 */
export function AdminPortalCard({ signedInAs }: { signedInAs: string | null }) {
  return (
    <Link
      href={signedInAs ? "/admin" : "/login"}
      className="card portal-card portal-card-primary h-100 text-decoration-none text-body"
    >
      <PortalCardBody
        icon="bi-shield-lock"
        title="ระบบบริหารจัดการ"
        badge="Admin Portal"
        variant="primary"
        description={
          signedInAs ? (
            <>
              <i className="bi bi-person-check me-1 text-success" />
              เข้าสู่ระบบอยู่แล้วในชื่อ <span className="fw-medium text-body">{signedInAs}</span>
            </>
          ) : (
            "สำหรับเจ้าหน้าที่ — ต้องเข้าสู่ระบบด้วยบัญชีที่ได้รับสิทธิ์"
          )
        }
        features={FEATURES}
        cta={signedInAs ? "ไปที่ระบบจัดการ" : "เข้าสู่ระบบ"}
      />
    </Link>
  );
}
