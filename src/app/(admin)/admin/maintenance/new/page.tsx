import { getTerms } from "@/lib/settings";
import { requireUser } from "@/lib/guard";
import { findAssetByCode } from "@/lib/asset-query";
import { PageHeader } from "@/components/admin/PageHeader";
import { AssetLookup } from "@/components/assets/AssetLookup";
import { MaintenanceForm } from "../MaintenanceForm";

export const metadata = { title: "แจ้งซ่อม" };

export default async function NewMaintenancePage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const t = await getTerms();
  const user = await requireUser("asset:write");
  const code = (await searchParams).code?.trim().slice(0, 64) || undefined;
  const asset = code ? await findAssetByCode(code, user) : null;

  return (
    <>
      <PageHeader title="แจ้งซ่อม / บันทึกการซ่อมบำรุง" icon="bi-tools" />
      <AssetLookup code={code} asset={asset} label={`${t.assetCode} หรือรหัสตรวจสอบ`}>
        {asset && <MaintenanceForm assetId={asset.id} value={null} />}
      </AssetLookup>
    </>
  );
}
