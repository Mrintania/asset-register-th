import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { assetScope } from "@/lib/scope";
import { currentFiscalYearBE, isoDate } from "@/lib/thai-date";
import { PageHeader } from "@/components/admin/PageHeader";
import { AssetForm } from "../../AssetForm";
import { loadFormOptions } from "@/lib/master-data";

export const metadata = { title: "แก้ไขครุภัณฑ์" };

export default async function EditAssetPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("asset:write");
  const { id } = await params;
  const a = await prisma.asset.findFirst({ where: { id, deletedAt: null, ...assetScope(user) } });
  if (!a) notFound();
  const { categories, locations } = await loadFormOptions(user);
  return (
    <>
      <PageHeader title="แก้ไขครุภัณฑ์" icon="bi-pencil-square" subtitle={`${a.assetCode} · ${a.assetName}`} />
      <AssetForm
        categories={categories}
        locations={locations}
        defaultFiscalYear={currentFiscalYearBE()}
        value={{
          id: a.id,
          assetCode: a.assetCode,
          requisitionNo: a.requisitionNo,
          assetName: a.assetName,
          categoryId: a.categoryId,
          requisitionUnit: a.requisitionUnit,
          locationId: a.locationId,
          brand: a.brand,
          model: a.model,
          serialNumber: a.serialNumber,
          acquisitionDate: isoDate(a.acquisitionDate),
          fiscalYear: a.fiscalYear,
          price: a.price.toString(),
          fundingSource: a.fundingSource,
          responsiblePerson: a.responsiblePerson,
          status: a.status,
          condition: a.condition,
          note: a.note,
          imageFileName: a.imageFileName,
        }}
      />
    </>
  );
}
