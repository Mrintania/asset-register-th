"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { assetScope, sectionScope, type ScopeUser } from "@/lib/scope";
import { logAudit } from "@/lib/audit";
import { ASSET_CONDITIONS, ASSET_STATUSES } from "@/lib/labels";
import { newVerificationCode } from "@/lib/verification";
import { deleteStoredFiles, ImageRejectedError, saveAssetImage } from "@/lib/storage";
import { filePaths, hideAssetPhotos, invalidateFileAccess } from "@/lib/file-access";
import { purgeCdn } from "@/lib/cdn";
import { invalidatePublicStats } from "@/lib/stats";
import {
  fail,
  formToObject,
  money,
  ok,
  optDate,
  optStr,
  parseId,
  reqStr,
  toActionError,
  type ActionResult,
} from "@/lib/action";

const schema = z.object({
  assetCode: reqStr("เลขที่ใบเบิก", 64),
  assetName: reqStr("ชื่อครุภัณฑ์", 255),
  categoryId: z.string().min(1, "กรุณาเลือกหมวดหมู่"),
  requisitionUnit: optStr(),
  locationId: z.string().min(1, "กรุณาเลือกแผนกที่เบิก"),
  brand: optStr(),
  model: optStr(),
  serialNumber: optStr(),
  acquisitionDate: optDate,
  fiscalYear: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 2400 || n > 2700) {
        ctx.addIssue({ code: "custom", message: "ปีงบประมาณ (พ.ศ.) ไม่ถูกต้อง" });
        return z.NEVER;
      }
      return n;
    }),
  price: money,
  fundingSource: optStr(),
  responsiblePerson: optStr(),
  status: z.enum(ASSET_STATUSES as [string, ...string[]], { error: "สถานะไม่ถูกต้อง" }),
  condition: z.enum(ASSET_CONDITIONS as [string, ...string[]], { error: "สภาพไม่ถูกต้อง" }),
  note: optStr(5000),
});

type Parsed = z.infer<typeof schema>;

function toData(d: Parsed) {
  return {
    ...d,
    status: d.status as Prisma.AssetCreateInput["status"],
    condition: d.condition as Prisma.AssetCreateInput["condition"],
    price: new Prisma.Decimal(d.price),
  };
}

function imageFrom(fd: FormData): File | null {
  const f = fd.get("image");
  return f instanceof File && f.size > 0 ? f : null;
}

/** Category must exist; section must exist AND be one the user may file assets under. */
async function assertRefs(categoryId: string, locationId: string, user: ScopeUser) {
  const [c, l] = await Promise.all([
    prisma.assetCategory.count({ where: { id: categoryId } }),
    prisma.assetLocation.count({ where: { AND: [{ id: locationId }, sectionScope(user)] } }),
  ]);
  if (!c || !l) throw new z.ZodError([{ code: "custom", path: [c ? "locationId" : "categoryId"], message: "ไม่พบข้อมูลที่เลือก", input: "" }]);
}

export async function createAsset(fd: FormData): Promise<ActionResult<{ id: string }>> {
  let saved: { imageFileName: string; thumbFileName: string } | null = null;
  try {
    const user = await assertUser("asset:write");
    const d = schema.parse(formToObject(fd));
    await assertRefs(d.categoryId, d.locationId, user);
    const image = imageFrom(fd);
    if (image) saved = await saveAssetImage(d.assetCode, image);

    // Verification codes are random; retry on the (astronomically rare) collision.
    let row;
    for (let attempt = 0; ; attempt++) {
      try {
        row = await prisma.asset.create({
          data: { ...toData(d), ...(saved ?? {}), verificationCode: newVerificationCode() },
        });
        break;
      } catch (e) {
        const target = (e as Prisma.PrismaClientKnownRequestError).meta?.target;
        if (attempt < 3 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && String(target).includes("verification")) continue;
        throw e;
      }
    }
    await logAudit({
      action: "เพิ่มครุภัณฑ์",
      entityType: "ASSET",
      entityId: row.id,
      detail: { assetCode: row.assetCode, assetName: row.assetName, image: !!saved },
      actor: user,
    });
    revalidatePath("/admin/assets");
    return ok("เพิ่มครุภัณฑ์เรียบร้อยแล้ว", { id: row.id });
  } catch (e) {
    if (saved) await deleteStoredFiles(saved.imageFileName, saved.thumbFileName);
    if (e instanceof ImageRejectedError) return fail(e.message);
    return toActionError(e);
  }
}

export async function updateAsset(id: string, fd: FormData): Promise<ActionResult<{ id: string }>> {
  let saved: { imageFileName: string; thumbFileName: string } | null = null;
  try {
    const user = await assertUser("asset:write");
    id = parseId(id);
    const before = await prisma.asset.findFirst({ where: { id, deletedAt: null, ...assetScope(user) } });
    if (!before) return fail("ไม่พบครุภัณฑ์");
    const d = schema.parse(formToObject(fd));
    await assertRefs(d.categoryId, d.locationId, user);
    const image = imageFrom(fd);
    const removeImage = fd.get("removeImage") === "on";
    if (image) saved = await saveAssetImage(d.assetCode, image);

    const imageFields = saved
      ? saved
      : removeImage
        ? { imageFileName: null, thumbFileName: null }
        : {};
    // Scoped again at write time: the asset may have been moved out of the
    // user's section since `before` was read.
    const { count } = await prisma.asset.updateMany({
      where: { id, deletedAt: null, ...assetScope(user) },
      data: { ...toData(d), ...imageFields },
    });
    if (count !== 1) {
      if (saved) await deleteStoredFiles(saved.imageFileName, saved.thumbFileName);
      return fail("ไม่พบครุภัณฑ์");
    }
    const row = await prisma.asset.findUniqueOrThrow({ where: { id } });

    if (saved || removeImage) {
      await deleteStoredFiles(before.imageFileName, before.thumbFileName);
      await purgeCdn(filePaths(before.imageFileName, before.thumbFileName));
    }
    invalidateFileAccess();
    if (!saved && !removeImage && before.categoryId !== row.categoryId) {
      const cats = await prisma.assetCategory.findMany({
        where: { id: { in: [before.categoryId, row.categoryId] } },
        select: { id: true, isPublic: true },
      });
      const pub = (cid: string) => cats.find((c) => c.id === cid)?.isPublic;
      if (pub(before.categoryId) && !pub(row.categoryId)) await hideAssetPhotos({ id });
    }

    const changed = (Object.keys(d) as (keyof Parsed)[]).filter(
      (k) => String(before[k] ?? "") !== String(row[k] ?? ""),
    );
    await logAudit({
      action: saved ? "แก้ไข + อัปโหลดภาพ" : removeImage ? "แก้ไข + ลบภาพ" : "แก้ไขครุภัณฑ์",
      entityType: "ASSET",
      entityId: id,
      detail: { assetCode: row.assetCode, changed },
      actor: user,
      isDemo: row.isDemo,
    });
    revalidatePath("/admin/assets");
    revalidatePath(`/admin/assets/${id}`);
    return ok("บันทึกการแก้ไขแล้ว", { id });
  } catch (e) {
    if (saved) await deleteStoredFiles(saved.imageFileName, saved.thumbFileName);
    if (e instanceof ImageRejectedError) return fail(e.message);
    return toActionError(e);
  }
}

/** Soft delete (ADMIN). Keeps history; frees nothing. Disposal should normally be a DISPOSE movement. */
export async function deleteAsset(id: string): Promise<ActionResult> {
  try {
    const user = await assertUser("asset:delete");
    id = parseId(id);
    const before = await prisma.asset.findFirst({ where: { id, deletedAt: null } });
    if (!before) return fail("ไม่พบครุภัณฑ์");
    const row = await prisma.asset.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        // Free the unique code so a correctly-entered replacement can reuse it;
        // the original code is kept in the note and the audit log.
        assetCode: `DEL-${Date.now().toString(36)}-${id.slice(-6)}`,
        note: `[ลบจากทะเบียน — เลขเดิม ${before.assetCode}]${before.note ? `\n${before.note}` : ""}`,
      },
    });
    invalidateFileAccess();
    invalidatePublicStats();
    await hideAssetPhotos({ id });
    await logAudit({
      action: "ลบครุภัณฑ์",
      entityType: "ASSET",
      entityId: id,
      detail: { note: "soft delete", assetCode: before.assetCode, assetName: row.assetName },
      actor: user,
      isDemo: row.isDemo,
    });
    revalidatePath("/admin/assets");
    return ok("ลบครุภัณฑ์ออกจากทะเบียนแล้ว");
  } catch (e) {
    return toActionError(e);
  }
}
