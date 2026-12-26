import type { AssetStatus, MaintenanceStatus } from "@prisma/client";
import { MAINTENANCE_STATUS_LABEL, MAINTENANCE_STATUS_VARIANT, STATUS_LABEL, STATUS_VARIANT } from "@/lib/labels";

export function StatusBadge({ status }: { status: AssetStatus }) {
  return <span className={`badge rounded-pill text-bg-${STATUS_VARIANT[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function MaintenanceStatusBadge({ status, className = "" }: { status: MaintenanceStatus; className?: string }) {
  return (
    <span className={`badge text-bg-${MAINTENANCE_STATUS_VARIANT[status]} ${className}`}>{MAINTENANCE_STATUS_LABEL[status]}</span>
  );
}

/** Marks rows created by the demo-data generator (isDemo = true). */
export function DemoBadge({ show = true, className = "ms-2" }: { show?: boolean; className?: string }) {
  return show ? <span className={`badge text-bg-warning ${className}`}>DEMO</span> : null;
}
