import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { assetScope } from "@/lib/scope";
import { isoDate } from "@/lib/thai-date";
import { PageHeader } from "@/components/admin/PageHeader";
import { MaintenanceForm } from "../MaintenanceForm";

export const metadata = { title: "แก้ไขงานซ่อม" };

export default async function EditMaintenancePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("asset:write");
  const { id } = await params;
  const m = await prisma.assetMaintenance.findFirst({
    where: { id, asset: { deletedAt: null, ...assetScope(user) } },
    include: { asset: { select: { id: true, assetCode: true, assetName: true } } },
  });
  if (!m) notFound();
  return (
    <>
      <PageHeader
        title="แก้ไขงานซ่อม"
        icon="bi-tools"
        subtitle={
          <Link href={`/admin/assets/${m.asset.id}`}>
            {m.asset.assetCode} · {m.asset.assetName}
          </Link>
        }
      />
      <div className="row justify-content-center">
        <div className="col-xl-8">
          <div className="card card-body">
            <MaintenanceForm
              assetId={m.asset.id}
              value={{
                id: m.id,
                type: m.type,
                detail: m.detail,
                cost: m.cost.toString(),
                vendor: m.vendor,
                startDate: isoDate(m.startDate),
                endDate: isoDate(m.endDate),
                status: m.status,
                note: m.note,
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
