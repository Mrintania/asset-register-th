import { requirePortal } from "@/lib/portal";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { assetSelect } from "@/lib/asset-query";
import { viewerAssetScope } from "@/lib/scope";
import { termsOf } from "@/lib/terms";
import { CONDITION_LABEL } from "@/lib/labels";
import { money, thaiDate, thaiDateTime } from "@/lib/thai-date";
import { AssetPhoto } from "@/components/assets/AssetPhoto";
import { StatusBadge } from "@/components/ui/StatusBadge";

export const metadata = { title: "รายละเอียดครุภัณฑ์" };

export default async function PublicAssetDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requirePortal(null);
  const settings = await getSettings();
  const t = termsOf(settings);
  // Restricted categories exist only for signed-in staff within their scope
  // (e.g. scanning a QR label).
  const a = await prisma.asset.findFirst({
    where: { AND: [{ id, deletedAt: null }, viewerAssetScope(viewer, settings)] },
    select: assetSelect(settings),
  });
  if (!a) notFound();

  const rows: [string, React.ReactNode][] = [
    [t.assetCode, <code key="c">{a.assetCode}</code>],
    ["หมวดหมู่", `${a.category.icon} ${a.category.categoryName}`],
    ["ยี่ห้อ / รุ่น", [a.brand, a.model].filter(Boolean).join(" / ") || "-"],
    ...(settings.publicShowSerial === "true" ? [["หมายเลขเครื่อง (S/N)", a.serialNumber || "-"] as [string, string]] : []),
    ["หน่วยที่เบิก", a.requisitionUnit || "-"],
    [`${t.section}ที่เบิก`, [a.location.locationName, a.location.building, a.location.room].filter(Boolean).join(" · ")],
    ...(settings.publicShowResponsible === "true" ? [["ผู้รับผิดชอบ", a.responsiblePerson || "-"] as [string, string]] : []),
    ["สภาพ", CONDITION_LABEL[a.condition]],
    ["วันที่ได้มา", thaiDate(a.acquisitionDate)],
    ["ปีงบประมาณ", a.fiscalYear ? `พ.ศ. ${a.fiscalYear}` : "-"],
    ...(settings.publicShowPrice === "true" ? [["ราคา", `${money(a.price)} บาท`] as [string, string]] : []),
    ...(settings.publicShowFunding === "true" ? [["แหล่งเงิน", a.fundingSource || "-"] as [string, string]] : []),
    ["ข้อมูลล่าสุด", thaiDateTime(a.updatedAt)],
  ];

  return (
    <div className="container py-4">
      <Link href="/assets" className="btn btn-light btn-sm mb-3">
        <i className="bi bi-arrow-left me-1" />
        กลับไปค้นหา
      </Link>
      <div className="row g-4">
        <div className="col-md-5">
          <AssetPhoto imageFileName={a.imageFileName} icon={a.category.icon} color={a.category.color} alt={a.assetName} />
        </div>
        <div className="col-md-7">
          <h1 className="h3 mb-2">{a.assetName}</h1>
          <div className="mb-3">
            <StatusBadge status={a.status} />
            {!a.category.isPublic && (
              <span className="badge text-bg-dark ms-2">
                <i className="bi bi-lock-fill me-1" />
                เฉพาะเจ้าหน้าที่
              </span>
            )}
          </div>
          <div className="card">
            <ul className="list-group list-group-flush">
              {rows.map(([k, v]) => (
                <li key={k} className="list-group-item d-flex gap-3">
                  <span className="text-secondary" style={{ minWidth: 150 }}>
                    {k}
                  </span>
                  <span>{v}</span>
                </li>
              ))}
            </ul>
          </div>
          <Link href={`/verify/${a.verificationCode}`} className="btn btn-outline-success mt-3">
            <i className="bi bi-patch-check me-1" />
            ใบรับรองการตรวจสอบ
          </Link>
        </div>
      </div>
    </div>
  );
}
