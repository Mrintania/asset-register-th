import { redirect } from "next/navigation";
import { currentUser } from "@/lib/guard";
import { allowedDomain, googleConfigured } from "@/lib/google";
import { AuthCard } from "@/components/auth/AuthCard";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "เข้าสู่ระบบเจ้าหน้าที่" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  not_registered: "บัญชี Google นี้ยังไม่ได้ลงทะเบียนในระบบ หรือถูกระงับ — ติดต่อผู้ดูแลระบบ",
  wrong_domain: "อนุญาตเฉพาะบัญชี Google ของหน่วยงานเท่านั้น",
  google_failed: "เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่",
  google_disabled: "ยังไม่ได้เปิดใช้การเข้าสู่ระบบด้วย Google",
  rate_limited: "พยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่",
  expired: "การเข้าสู่ระบบหมดอายุ กรุณาเริ่มใหม่",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string }> }) {
  if (await currentUser()) redirect("/admin");
  const { error, reset } = await searchParams;
  const domain = allowedDomain();
  return (
    <AuthCard title="เข้าสู่ระบบเจ้าหน้าที่" subtitle="สำหรับเจ้าหน้าที่ที่ได้รับสิทธิ์เท่านั้น">
      {error && ERRORS[error] && (
        <div className="alert alert-danger small" role="alert">
          <i className="bi bi-exclamation-triangle me-2" />
          {ERRORS[error].replace("ของหน่วยงาน", `@${domain}`)}
        </div>
      )}
      {reset === "1" && (
        <div className="alert alert-success small" role="status">
          <i className="bi bi-check-circle me-2" />
          ตั้งรหัสผ่านใหม่แล้ว กรุณาเข้าสู่ระบบ
        </div>
      )}
      <LoginForm google={googleConfigured()} domain={domain} />
    </AuthCard>
  );
}
