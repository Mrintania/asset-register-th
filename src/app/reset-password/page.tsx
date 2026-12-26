import Link from "next/link";
import { findPasswordToken } from "@/lib/password-token";
import { AuthCard } from "@/components/auth/AuthCard";
import { ResetForm } from "./ResetForm";

export const metadata = { title: "ตั้งรหัสผ่านใหม่", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const t = await findPasswordToken(token);
  return (
    <AuthCard
      title={t?.purpose === "invite" ? "ตั้งรหัสผ่านครั้งแรก" : "ตั้งรหัสผ่านใหม่"}
      subtitle={t ? `บัญชี ${t.user.username}` : undefined}
      back={{ href: "/login", label: "กลับไปหน้าเข้าสู่ระบบ" }}
    >
      {t ? (
        <ResetForm token={token} />
      ) : (
        <div className="alert alert-warning small mb-0">
          ลิงก์ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว — <Link href="/forgot-password">ขอลิงก์ใหม่</Link>
        </div>
      )}
    </AuthCard>
  );
}
