"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Prisma, type MaintenanceStatus, type MaintenanceType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { assetScope } from "@/lib/scope";
import { logAudit } from "@/lib/audit";
import { MAINTENANCE_STATUSES, MAINTENANCE_TYPES } from "@/lib/labels";
import { syncAssetRepairStatus } from "@/lib/maintenance";
import { fail, formToObject, money, ok, optDate, optStr, parseId, reqStr, toActionError, type ActionResult } from "@/lib/action";

const schema = z.object({
  type: z.enum(MAINTENANCE_TYPES as [string, ...string[]]),
  detail: reqStr("รายละเอียดอาการ", 5000),
  cost: money,
  vendor: optStr(),
  startDate: optDate,
  endDate: optDate,
  status: z.enum(MAINTENANCE_STATUSES as [string, ...string[]]),
  note: optStr(2000),
});

function toData(d: z.infer<typeof schema>) {
  const status = d.status as MaintenanceStatus;
  const closed = status === "COMPLETED" || status === "UNREPAIRABLE";
  return {
    ...d,
    type: d.type as MaintenanceType,
    status,
    cost: new Prisma.Decimal(d.cost),
    // Closing a job without an end date stamps today.
    endDate: d.endDate ?? (closed ? new Date(new Date().toISOString().slice(0, 10)) : null),
  };
}

export async function createMaintenance(assetId: string, fd: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await assertUser("asset:write");
    assetId = parseId(assetId);
    const d = toData(schema.parse(formToObject(fd)));
    const asset = await prisma.asset.findFirst({ where: { id: assetId, deletedAt: null, ...assetScope(user) } });
    if (!asset) return fail("ไม่พบครุภัณฑ์");
    if (asset.status === "DISPOSED" || asset.status === "LOST") return fail("ครุภัณฑ์ที่จำหน่าย/สูญหายแล้ว ไม่สามารถแจ้งซ่อมได้");
    const row = await prisma.$transaction(async (tx) => {
      const r = await tx.assetMaintenance.create({
        data: { ...d, assetId, by: user.displayName, byUserId: user.id, isDemo: asset.isDemo },
      });
      await syncAssetRepairStatus(tx, assetId);
      return r;
    });
    await logAudit({
      action: "ซ่อม",
      entityType: "MAINTENANCE",
      entityId: row.id,
      detail: { assetCode: asset.assetCode, status: row.status, cost: d.cost.toString() },
      actor: user,
      isDemo: row.isDemo,
    });
    revalidatePath("/admin/maintenance");
    revalidatePath(`/admin/assets/${assetId}`);
    return ok("บันทึกงานซ่อมแล้ว", { id: row.id });
  } catch (e) {
    return toActionError(e);
  }
}

export async function updateMaintenance(id: string, fd: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await assertUser("asset:write");
    id = parseId(id);
    const d = toData(schema.parse(formToObject(fd)));
    // Jobs of soft-deleted assets are history, not editable records.
    const job = await prisma.assetMaintenance.findFirst({
      where: { id, asset: { deletedAt: null, ...assetScope(user) } },
      select: { id: true },
    });
    if (!job) return fail("ไม่พบงานซ่อม");
    const row = await prisma.$transaction(async (tx) => {
      const r = await tx.assetMaintenance.update({ where: { id }, data: d });
      await syncAssetRepairStatus(tx, r.assetId);
      return r;
    });
    await logAudit({
      action: "ซ่อม (แก้ไข)",
      entityType: "MAINTENANCE",
      entityId: id,
      detail: { status: row.status, cost: d.cost.toString() },
      actor: user,
      isDemo: row.isDemo,
    });
    revalidatePath("/admin/maintenance");
    revalidatePath(`/admin/assets/${row.assetId}`);
    return ok("บันทึกการแก้ไขงานซ่อมแล้ว", { id: row.assetId });
  } catch (e) {
    return toActionError(e);
  }
}
