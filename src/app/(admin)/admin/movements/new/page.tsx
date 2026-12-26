import { getTerms } from "@/lib/settings";
import { requireUser } from "@/lib/guard";
import { isSectionScoped } from "@/lib/rbac";
import { allowedActions } from "@/lib/movements";
import { findAssetByCode } from "@/lib/asset-query";
import { loadFormOptions } from "@/lib/master-data";
import { PageHeader } from "@/components/admin/PageHeader";
import { AssetLookup } from "@/components/assets/AssetLookup";
import { MovementForm } from "../MovementForm";

export const metadata = { title: "บันทึกย้าย / ยืม / คืน" };

export default async function NewMovementPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const t = await getTerms();
  const user = await requireUser("asset:write");
  const code = (await searchParams).code?.trim().slice(0, 64) || undefined;
  const asset = code ? await findAssetByCode(code, user) : null;
  const allowed = asset ? allowedActions(asset.status, user) : [];
  // Section officers return to their own section only — no destination to pick.
  const locations = allowed.length && !isSectionScoped(user.role) ? (await loadFormOptions(user)).locations : [];

  return (
    <>
      <PageHeader title="บันทึกย้าย / ยืม / คืน" icon="bi-arrow-left-right" />
      <AssetLookup code={code} asset={asset} label={`${t.assetCode} หรือรหัสตรวจสอบ (จากป้าย QR)`}>
        {asset &&
          (allowed.length === 0 ? (
            <div className="text-secondary">ครุภัณฑ์สถานะนี้ไม่สามารถทำรายการเคลื่อนย้ายได้</div>
          ) : (
            <MovementForm assetId={asset.id} currentLocationId={asset.locationId} allowed={allowed} locations={locations} />
          ))}
      </AssetLookup>
    </>
  );
}
