import { redirect } from "next/navigation";
import { currentFiscalYearBE } from "@/lib/thai-date";
import { logoUrl } from "@/lib/storage-url";
import { addressManaged, readAddress } from "@/lib/web-address";
import { setupNeeded } from "@/lib/setup-state";
import { APP_VERSION } from "@/lib/version";
import { SetupWizard } from "./SetupWizard";

export const metadata = { title: "ตั้งค่าครั้งแรก" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  // Database unreachable: say so here instead of a blank error page.
  const needed = await setupNeeded().catch(() => null);
  if (needed === false) redirect("/login");
  const address = addressManaged() ? { saved: await readAddress() } : null;
  return (
    <main className="min-vh-100 bg-light py-4">
      <div className="container" style={{ maxWidth: 760 }}>
        {needed === null ? (
          <div className="alert alert-danger" role="alert">
            <h1 className="h5">ยังเชื่อมต่อฐานข้อมูลไม่ได้</h1>
            ถ้าเพิ่งเริ่มระบบ ให้รอสักครู่แล้วโหลดหน้านี้ใหม่ ถ้ายังไม่ได้ ให้ผู้ดูแลเครื่องดูบันทึกการทำงานของระบบ
          </div>
        ) : (
          <SetupWizard fiscalYear={currentFiscalYearBE()} defaultLogo={logoUrl("")} address={address} />
        )}
        <div className="text-center small text-secondary mt-3">เวอร์ชัน {APP_VERSION}</div>
      </div>
    </main>
  );
}
