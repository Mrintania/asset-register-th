import { getTerms } from "@/lib/settings";
import { requirePortal } from "@/lib/portal";
import { redirect } from "next/navigation";
import { QrScanButton } from "@/components/assets/QrScanButton";

export const metadata = { title: "ตรวจสอบครุภัณฑ์" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  await requirePortal(null);
  const t = await getTerms();
  const code = (await searchParams).code?.trim();
  if (code) redirect(`/verify/${encodeURIComponent(code.slice(0, 64))}`);
  return (
    <div className="container py-5" style={{ maxWidth: 560 }}>
      <div className="card">
        <div className="card-body p-4 p-md-5 text-center">
          <i className="bi bi-patch-check text-success verify-badge" />
          <h1 className="h4 mt-2">ตรวจสอบครุภัณฑ์</h1>
          <p className="text-secondary">กรอกรหัสตรวจสอบจากป้าย QR หรือ{t.assetCode} หรือสแกนป้ายด้วยกล้อง</p>
          <form method="get" className="d-flex gap-2">
            <input name="code" className="form-control form-control-lg" placeholder="เช่น K7Q2-M9TX-4P" autoFocus required />
            <button className="btn btn-success btn-lg text-nowrap">ตรวจสอบ</button>
          </form>
          <div className="d-flex align-items-center gap-2 my-3 text-secondary small">
            <hr className="flex-grow-1 my-0" />
            หรือ
            <hr className="flex-grow-1 my-0" />
          </div>
          <QrScanButton hrefPrefix="/verify/" className="btn btn-outline-success btn-lg w-100" />
        </div>
      </div>
    </div>
  );
}
