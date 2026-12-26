import Link from "next/link";
import type { findAssetByCode } from "@/lib/asset-query";
import { AssetThumb } from "@/components/assets/AssetThumb";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { QrScanButton } from "@/components/assets/QrScanButton";

type FoundAsset = NonNullable<Awaited<ReturnType<typeof findAssetByCode>>>;

/**
 * "Find asset by requisition no. / QR code" step shared by the movement and
 * repair entry pages: GET search form, not-found notice, then a card with the
 * asset header and the page's form (children) once found.
 */
export function AssetLookup({
  code,
  asset,
  label,
  children,
}: {
  code: string | undefined;
  asset: FoundAsset | null;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="row justify-content-center">
      <div className="col-xl-8">
        <form method="get" className="card card-body mb-4">
          <label htmlFor="code" className="form-label">
            {label}
          </label>
          <div className="input-group">
            <input id="code" name="code" className="form-control" defaultValue={code ?? ""} autoFocus={!asset} maxLength={64} />
            <button className="btn btn-primary" type="submit">
              <i className="bi bi-search me-1" />
              ค้นหา
            </button>
          </div>
          <div className="mt-2">
            <QrScanButton hrefPrefix="?code=" className="btn btn-sm btn-outline-secondary" label="สแกนป้าย QR ด้วยกล้อง" />
          </div>
        </form>

        {code && !asset && <div className="alert alert-warning">ไม่พบครุภัณฑ์ “{code}”</div>}

        {asset && (
          <div className="card">
            <div className="card-header d-flex align-items-center gap-3">
              <AssetThumb
                thumbFileName={asset.thumbFileName}
                icon={asset.category.icon}
                color={asset.category.color}
                alt={asset.assetName}
              />
              <div className="flex-grow-1">
                <Link href={`/admin/assets/${asset.id}`} className="fw-medium">
                  {asset.assetName}
                </Link>
                <div className="small text-secondary">
                  <code>{asset.assetCode}</code> · อยู่ที่ {asset.location.locationName}
                </div>
              </div>
              <StatusBadge status={asset.status} />
            </div>
            <div className="card-body">{children}</div>
          </div>
        )}
      </div>
    </div>
  );
}
