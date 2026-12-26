import "server-only";
import type { AssetStatus, MovementAction, Prisma } from "@prisma/client";
import { isSectionScoped } from "@/lib/rbac";
import { DEFAULT_TERMS } from "@/lib/terms";
import { assetScope, type ScopeUser } from "@/lib/scope";

export class MovementRuleError extends Error {}

/** Which current statuses allow each action (keeps the register consistent). */
const ALLOWED_FROM: Record<MovementAction, AssetStatus[]> = {
  TRANSFER: ["ACTIVE", "DAMAGED", "IN_REPAIR"],
  BORROW: ["ACTIVE"],
  RETURN: ["BORROWED"],
  DISPOSE: ["ACTIVE", "DAMAGED", "IN_REPAIR", "LOST"],
  LOST: ["ACTIVE", "BORROWED", "DAMAGED", "IN_REPAIR"],
};

/**
 * A section officer can't move an asset into another section (it would leave
 * their scope, and transfers between sections are the central asset office's
 * job), so TRANSFER is never offered to them and RETURN stays in the section.
 */
const canTransfer = (user: ScopeUser | undefined) => !user || !isSectionScoped(user.role);

export const allowedActions = (status: AssetStatus, user?: ScopeUser) =>
  (Object.keys(ALLOWED_FROM) as MovementAction[]).filter(
    (a) => ALLOWED_FROM[a].includes(status) && (a !== "TRANSFER" || canTransfer(user)),
  );

export interface MovementInput {
  assetId: string;
  action: MovementAction;
  toLocationId: string | null;
  borrowerName: string | null;
  dueDate: Date | null;
  dateTime: Date;
  note: string | null;
  by: string;
  byUserId: string | null;
  /** The signed-in user; limits which assets and actions are allowed. Omitted only by seed/tests. */
  user?: ScopeUser;
  isDemo?: boolean;
  /** The organisation's word for a section, for the messages below. */
  sectionTerm?: string;
}

/**
 * Record a movement AND apply its effect on the asset in one transaction, so
 * the register's status/location can never disagree with its history.
 */
export async function applyMovement(tx: Prisma.TransactionClient, m: MovementInput) {
  const section = m.sectionTerm ?? DEFAULT_TERMS.section;
  const asset = await tx.asset.findFirst({
    where: { id: m.assetId, deletedAt: null, ...(m.user ? assetScope(m.user) : {}) },
    select: { id: true, assetCode: true, status: true, locationId: true, isDemo: true },
  });
  if (!asset) throw new MovementRuleError("ไม่พบครุภัณฑ์");
  if (!ALLOWED_FROM[m.action].includes(asset.status))
    throw new MovementRuleError(`ครุภัณฑ์สถานะปัจจุบันไม่สามารถทำรายการนี้ได้`);
  if (m.action === "TRANSFER" && !canTransfer(m.user))
    throw new MovementRuleError(`เจ้าหน้าที่${section}ย้ายครุภัณฑ์ไป${section}อื่นไม่ได้ กรุณาติดต่อเจ้าหน้าที่พัสดุ`);

  // A section officer's return always lands back in their own section.
  let toLocationId = canTransfer(m.user) ? m.toLocationId : null;
  let nextStatus: AssetStatus = asset.status;

  switch (m.action) {
    case "TRANSFER":
      if (!toLocationId) throw new MovementRuleError(`กรุณาเลือก${section}ปลายทาง`);
      if (toLocationId === asset.locationId) throw new MovementRuleError(`${section}ปลายทางเป็น${section}เดิม`);
      break;
    case "BORROW":
      if (!m.borrowerName) throw new MovementRuleError("กรุณาระบุชื่อผู้ยืม");
      nextStatus = "BORROWED";
      break;
    case "RETURN": {
      const open = await tx.assetMovement.findFirst({
        where: { assetId: asset.id, action: "BORROW", returnedAt: null },
        orderBy: { dateTime: "desc" },
      });
      if (open) await tx.assetMovement.update({ where: { id: open.id }, data: { returnedAt: m.dateTime } });
      nextStatus = "ACTIVE";
      break;
    }
    case "DISPOSE":
      nextStatus = "DISPOSED";
      toLocationId = null;
      break;
    case "LOST":
      nextStatus = "LOST";
      toLocationId = null;
      break;
  }

  // Compare-and-set on the state the rules were checked against. Two people
  // lending the same item at once both pass the check above; only one of
  // these updates matches, the other aborts its transaction.
  const { count } = await tx.asset.updateMany({
    where: { id: asset.id, status: asset.status, locationId: asset.locationId, deletedAt: null },
    data: {
      status: nextStatus,
      ...(toLocationId && (m.action === "TRANSFER" || m.action === "RETURN") ? { locationId: toLocationId } : {}),
    },
  });
  if (count !== 1) throw new MovementRuleError("ครุภัณฑ์ถูกแก้ไขโดยผู้อื่นระหว่างทำรายการ กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง");

  const movement = await tx.assetMovement.create({
    data: {
      assetId: asset.id,
      action: m.action,
      fromLocationId: asset.locationId,
      toLocationId,
      borrowerName: m.action === "BORROW" ? m.borrowerName : null,
      dueDate: m.action === "BORROW" ? m.dueDate : null,
      dateTime: m.dateTime,
      note: m.note,
      by: m.by,
      byUserId: m.byUserId,
      isDemo: m.isDemo ?? asset.isDemo,
    },
  });
  return { movement, asset };
}
