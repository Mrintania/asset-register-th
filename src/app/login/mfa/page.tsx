import { redirect } from "next/navigation";
import { readChallenge } from "@/lib/login";
import { mfaMethods } from "@/lib/mfa";
import { maskEmail } from "@/lib/mail";
import { AuthCard } from "@/components/auth/AuthCard";
import { MfaForm } from "./MfaForm";

export const metadata = { title: "ยืนยันตัวตนขั้นที่ 2" };
export const dynamic = "force-dynamic";

export default async function MfaPage() {
  const ch = await readChallenge();
  if (!ch || !ch.mfaRequired) redirect("/login?error=expired");
  const m = mfaMethods(ch.user);
  return (
    <AuthCard title="ยืนยันตัวตนขั้นที่ 2" subtitle={ch.user.displayName} back={{ href: "/login", label: "กลับไปหน้าเข้าสู่ระบบ" }}>
      <MfaForm totp={m.totp} email={m.email ? maskEmail(ch.user.email!) : null} />
    </AuthCard>
  );
}
