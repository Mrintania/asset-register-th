/* eslint-disable @next/next/no-img-element -- QR SVG route */
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { assetWhere, parseFilters } from "@/lib/asset-query";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/admin/PageHeader";
import { AssetFilterBar } from "@/components/assets/AssetFilterBar";
import { PrintButton } from "../reports/print/PrintButton";
import { loadFormOptions } from "@/lib/master-data";

export const metadata = { title: "พิมพ์ป้าย QR" };
const MAX = 240;

export default async function LabelsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser("asset:read");
  const f = parseFilters(await searchParams);
  const [opts, settings, rows] = await Promise.all([
    loadFormOptions(user),
    getSettings(),
    prisma.asset.findMany({
      where: assetWhere(f, { user }),
      orderBy: { assetCode: "asc" },
      take: MAX,
      select: { id: true, assetCode: true, assetName: true, verificationCode: true },
    }),
  ]);

  return (
    <>
      <div className="no-print">
        <PageHeader
          title="พิมพ์ป้าย QR ครุภัณฑ์"
          icon="bi-qr-code"
          subtitle={`${rows.length} ป้าย${rows.length === MAX ? ` (สูงสุด ${MAX} ต่อครั้ง)` : ""} · 3 คอลัมน์ต่อแถว บนกระดาษ A4`}
          actions={<PrintButton />}
        />
        <AssetFilterBar basePath="/admin/labels" filters={f} categories={opts.categories} locations={opts.locations} />
      </div>
      <div className="label-scroll">
        <div className="label-sheet row row-cols-3 g-2 bg-white p-2 rounded-3">
          {rows.map((a) => (
            <div className="col print-avoid-break" key={a.id}>
              <div className="border rounded-2 p-2 d-flex gap-2 align-items-center h-100" style={{ fontSize: 11 }}>
                <img src={`/api/qr/${a.verificationCode}`} alt="" width={72} height={72} />
                <div className="min-w-0 lh-sm">
                  <div className="text-secondary text-truncate" style={{ fontSize: 9 }}>
                    {settings.organizationName}
                  </div>
                  <div className="fw-bold text-break">{a.assetCode}</div>
                  <div className="text-truncate">{a.assetName}</div>
                  <div className="font-monospace" style={{ fontSize: 10 }}>
                    {a.verificationCode}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
