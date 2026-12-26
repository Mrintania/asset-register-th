import "server-only";
import type { MaintenanceStatus, Prisma } from "@prisma/client";

const OPEN: MaintenanceStatus[] = ["PENDING", "IN_PROGRESS"];

/**
 * Keep Asset.status in step with its repair jobs:
 *  - any open job            → IN_REPAIR (unless disposed/lost/borrowed)
 *  - last job UNREPAIRABLE   → DAMAGED
 *  - all jobs closed, was IN_REPAIR → ACTIVE
 */
export async function syncAssetRepairStatus(tx: Prisma.TransactionClient, assetId: string) {
  const asset = await tx.asset.findUnique({ where: { id: assetId }, select: { status: true } });
  if (!asset || ["DISPOSED", "LOST", "BORROWED"].includes(asset.status)) return;
  const openCount = await tx.assetMaintenance.count({ where: { assetId, status: { in: OPEN } } });
  if (openCount > 0) {
    if (asset.status !== "IN_REPAIR") await tx.asset.update({ where: { id: assetId }, data: { status: "IN_REPAIR" } });
    return;
  }
  const last = await tx.assetMaintenance.findFirst({
    where: { assetId },
    orderBy: { updatedAt: "desc" },
    select: { status: true },
  });
  if (last?.status === "UNREPAIRABLE") {
    await tx.asset.update({ where: { id: assetId }, data: { status: "DAMAGED", condition: "POOR" } });
  } else if (asset.status === "IN_REPAIR") {
    await tx.asset.update({ where: { id: assetId }, data: { status: "ACTIVE" } });
  }
}
