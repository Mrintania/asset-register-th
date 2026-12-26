"use server";

import { getTerms } from "@/lib/settings";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { MovementAction } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { MOVEMENT_ACTIONS, MOVEMENT_LABEL } from "@/lib/labels";
import { applyMovement, MovementRuleError } from "@/lib/movements";
import { fail, formToObject, ok, optDate, optStr, toActionError, type ActionResult } from "@/lib/action";

const schema = z.object({
  assetId: z.string().min(1),
  action: z.enum(MOVEMENT_ACTIONS as [string, ...string[]], { error: "กรุณาเลือกประเภทรายการ" }),
  toLocationId: optStr(40),
  borrowerName: optStr(),
  dueDate: optDate,
  // datetime-local is wall-clock time in Bangkok
  dateTime: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v) return new Date();
      const d = new Date(`${v.length === 16 ? `${v}:00` : v}+07:00`);
      if (Number.isNaN(d.getTime())) {
        ctx.addIssue({ code: "custom", message: "วันเวลาไม่ถูกต้อง" });
        return z.NEVER;
      }
      if (d.getTime() > Date.now() + 5 * 60_000) {
        ctx.addIssue({ code: "custom", message: "วันเวลาต้องไม่เป็นอนาคต" });
        return z.NEVER;
      }
      return d;
    }),
  note: optStr(2000),
});

export async function recordMovement(fd: FormData): Promise<ActionResult<{ assetId: string }>> {
  try {
    const user = await assertUser("asset:write");
    const d = schema.parse(formToObject(fd));
    const action = d.action as MovementAction;
    const sectionTerm = (await getTerms()).section;
    const { movement, asset } = await prisma.$transaction((tx) =>
      applyMovement(tx, {
        sectionTerm,
        assetId: d.assetId,
        action,
        toLocationId: d.toLocationId,
        borrowerName: d.borrowerName,
        dueDate: d.dueDate,
        dateTime: d.dateTime,
        note: d.note,
        by: user.displayName,
        byUserId: user.id,
        user,
      }),
    );
    await logAudit({
      action: action === "BORROW" || action === "RETURN" ? "ยืม-คืน" : action === "TRANSFER" ? "ย้าย" : MOVEMENT_LABEL[action],
      entityType: "MOVEMENT",
      entityId: movement.id,
      detail: { assetId: asset.id, assetCode: asset.assetCode, action, borrower: d.borrowerName },
      actor: user,
      isDemo: movement.isDemo,
    });
    revalidatePath("/admin/movements");
    revalidatePath(`/admin/assets/${asset.id}`);
    return ok(`บันทึกรายการ “${MOVEMENT_LABEL[action]}” เรียบร้อย`, { assetId: asset.id });
  } catch (e) {
    if (e instanceof MovementRuleError) return fail(e.message);
    return toActionError(e);
  }
}
