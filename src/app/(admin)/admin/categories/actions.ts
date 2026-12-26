"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { logAudit } from "@/lib/audit";
import { hideAssetPhotos, invalidateFileAccess } from "@/lib/file-access";
import { invalidatePublicStats } from "@/lib/stats";
import { formToObject, ok, optStr, parseId, reqStr, toActionError, type ActionResult } from "@/lib/action";

const schema = z.object({
  categoryName: reqStr("ชื่อหมวดหมู่"),
  code: optStr(32),
  icon: z.string().trim().min(1, "กรุณาระบุไอคอน").max(16),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "รหัสสีไม่ถูกต้อง"),
  note: optStr(2000),
  // Unchecked checkboxes are absent from FormData.
  isPublic: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

export async function saveCategory(id: string | null, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertUser("master:write");
    id = id === null ? null : parseId(id);
    const data = schema.parse(formToObject(fd));
    const before = id ? await prisma.assetCategory.findUnique({ where: { id }, select: { isPublic: true } }) : null;
    const row = id
      ? await prisma.assetCategory.update({ where: { id }, data })
      : await prisma.assetCategory.create({ data });
    // isPublic decides who may see these assets and their photos.
    invalidateFileAccess();
    invalidatePublicStats();
    // Made restricted: photos already cached by Cloudflare/browsers under their
    // public URLs must stop resolving.
    if (before?.isPublic && !row.isPublic) await hideAssetPhotos({ categoryId: row.id });
    await logAudit({
      action: id ? "แก้ไขหมวดหมู่" : "เพิ่มหมวดหมู่",
      entityType: "CATEGORY",
      entityId: row.id,
      detail: { categoryName: row.categoryName, isPublic: row.isPublic },
      actor: user,
      isDemo: row.isDemo,
    });
    revalidatePath("/admin/categories");
    return ok(id ? "บันทึกการแก้ไขแล้ว" : "เพิ่มหมวดหมู่แล้ว");
  } catch (e) {
    return toActionError(e);
  }
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  try {
    const user = await assertUser("master:write");
    id = parseId(id);
    const used = await prisma.asset.count({ where: { categoryId: id } });
    if (used > 0) return { ok: false, message: `ลบไม่ได้ มีครุภัณฑ์ในหมวดนี้ ${used} รายการ` };
    const row = await prisma.assetCategory.delete({ where: { id } });
    await logAudit({
      action: "ลบหมวดหมู่",
      entityType: "CATEGORY",
      entityId: id,
      detail: { categoryName: row.categoryName },
      actor: user,
      isDemo: row.isDemo,
    });
    revalidatePath("/admin/categories");
    return ok("ลบหมวดหมู่แล้ว");
  } catch (e) {
    return toActionError(e);
  }
}
