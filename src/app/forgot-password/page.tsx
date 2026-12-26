import { AuthCard } from "@/components/auth/AuthCard";
import { canSendMail } from "@/lib/mail";
import { ForgotForm } from "./ForgotForm";

export const metadata = { title: "ลืมรหัสผ่าน" };
export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="ลืมรหัสผ่าน"
      subtitle="ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลที่ผู้ดูแลระบบลงทะเบียนไว้"
      back={{ href: "/login", label: "กลับไปหน้าเข้าสู่ระบบ" }}
    >
      {canSendMail() ? (
        <ForgotForm />
      ) : (
        <div className="alert alert-warning small mb-0">ระบบยังไม่ได้ตั้งค่าการส่งอีเมล กรุณาติดต่อผู้ดูแลระบบเพื่อตั้งรหัสผ่านใหม่</div>
      )}
    </AuthCard>
  );
}
