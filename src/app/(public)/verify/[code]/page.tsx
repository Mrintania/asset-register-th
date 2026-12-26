import { requirePortal } from "@/lib/portal";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { normaliseVerificationCode } from "@/lib/verification";
import { viewerAssetScope } from "@/lib/scope";
import { termsOf } from "@/lib/terms";
import { STATUS_LABEL } from "@/lib/labels";
import { thaiDateLong, thaiDateTime } from "@/lib/thai-date";
import { AssetThumb } from "@/components/assets/AssetThumb";
import { StatusBadge } from "@/components/ui/StatusBadge";

export const metadata = { title: "ผลการตรวจสอบครุภัณฑ์" };

/** A stray "%" in a hand-typed URL must be a "not found", not a 500. */
function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export default async function VerifyResult({ params }: { params: Promise<{ code: string }> }) {
  const raw = safeDecode((await params).code).trim().slice(0, 64);
  const code = normaliseVerificationCode(raw);
  const viewer = await requirePortal(null);
  const settings = await getSettings();
  const t = termsOf(settings);
  // Restricted categories answer "not found" to the public (and to a section
  // officer outside their section) — same response as a code that doesn't
  // exist, so the page can't confirm they're in the register.
  const a = await prisma.asset.findFirst({
    where: {
      AND: [{ deletedAt: null, OR: [{ verificationCode: code }, { assetCode: raw }] }, viewerAssetScope(viewer, settings)],
    },
    select: {
      id: true,
      assetCode: true,
      assetName: true,
      status: true,
      verificationCode: true,
      thumbFileName: true,
      updatedAt: true,
      category: { select: { categoryName: true, icon: true, color: true } },
      location: { select: { locationName: true } },
    },
  });

  if (!a)
    return (
      <div className="container py-5" style={{ maxWidth: 600 }}>
        <div className="card border-danger">
          <div className="card-body p-4 text-center">
            <i className="bi bi-x-octagon text-danger verify-badge" />
            <h1 className="h4 mt-2">ไม่พบข้อมูลในทะเบียน</h1>
            <p className="text-secondary mb-4">
              ไม่พบครุภัณฑ์รหัส <code>{raw}</code> ในทะเบียนของ {settings.organizationName}
              <br />
              กรุณาตรวจสอบรหัสอีกครั้ง หรือแจ้งเจ้าหน้าที่พัสดุ
            </p>
            <Link href="/verify" className="btn btn-outline-secondary">
              ตรวจสอบรหัสอื่น
            </Link>
          </div>
        </div>
      </div>
    );

  const valid = a.status !== "DISPOSED" && a.status !== "LOST";
  return (
    <div className="container py-5" style={{ maxWidth: 640 }}>
      <div className={`card border-2 ${valid ? "border-success" : "border-warning"}`}>
        <div className="card-body p-4 p-md-5">
          <div className="text-center mb-4">
            <i className={`bi ${valid ? "bi-patch-check-fill text-success" : "bi-exclamation-triangle-fill text-warning"} verify-badge`} />
            <h1 className="h4 mt-2 mb-1">{valid ? "ครุภัณฑ์นี้อยู่ในทะเบียน" : `ครุภัณฑ์นี้มีสถานะ “${STATUS_LABEL[a.status]}”`}</h1>
            <div className="text-secondary small">{settings.organizationName}</div>
          </div>
          <div className="d-flex gap-3 align-items-center mb-3">
            <AssetThumb thumbFileName={a.thumbFileName} icon={a.category.icon} color={a.category.color} alt={a.assetName} />
            <div>
              <div className="fw-medium">{a.assetName}</div>
              <div className="small text-secondary">
                {a.category.categoryName} · {a.location.locationName}
              </div>
            </div>
          </div>
          <ul className="list-group mb-4">
            <li className="list-group-item d-flex justify-content-between">
              <span className="text-secondary">{t.assetCode}</span>
              <code>{a.assetCode}</code>
            </li>
            <li className="list-group-item d-flex justify-content-between">
              <span className="text-secondary">รหัสตรวจสอบ</span>
              <span className="font-monospace">{a.verificationCode}</span>
            </li>
            <li className="list-group-item d-flex justify-content-between">
              <span className="text-secondary">สถานะ</span>
              <StatusBadge status={a.status} />
            </li>
            <li className="list-group-item d-flex justify-content-between">
              <span className="text-secondary">ปรับปรุงข้อมูลล่าสุด</span>
              <span>{thaiDateTime(a.updatedAt)}</span>
            </li>
          </ul>
          <div className="text-center small text-secondary mb-3">ตรวจสอบเมื่อ {thaiDateLong(new Date())}</div>
          <div className="d-flex gap-2 justify-content-center">
            <Link href={`/assets/${a.id}`} className="btn btn-primary">
              ดูรายละเอียด
            </Link>
            <Link href="/verify" className="btn btn-outline-secondary">
              ตรวจสอบรหัสอื่น
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
