"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { fail, ok, toActionError } from "@/lib/action";
import { ASSET_IMPORT_MAX_BYTES, checkAssetImport, importAssets, type AssetImportIssue } from "@/lib/asset-import";
import { AssetNumberError } from "@/lib/asset-number-server";
import { logAudit } from "@/lib/audit";
import { decodeCsv } from "@/lib/csv";
import { prisma } from "@/lib/db";
import { assertUser } from "@/lib/guard";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { invalidatePublicStats } from "@/lib/stats";
import { termsOf } from "@/lib/terms";

// Enough to see what is wrong or that it was read correctly; the file can hold thousands.
const MAX_ISSUES = 200;
const MAX_PREVIEW = 20;

export interface AssetPreview {
  line: number;
  code: string;
  name: string;
  category: string;
  section: string;
  date: Date | null;
  fiscalYear: number | null;
  price: number;
  status: string;
}

export interface AssetImportResult {
  total: number;
  preview: AssetPreview[];
  value: number;
  issues: AssetImportIssue[];
  issueCount: number;
  ignored: string[];
  unknownCategories: string[];
  unknownSections: string[];
  imported?: boolean;
}

/** Like ActionResult, but a failed check still carries the per-row report. */
export type AssetImportResponse = { ok: boolean; message: string; data?: AssetImportResult };

/**
 * mode=check: validate only. mode=import: validate again (the file or the
 * register may have changed) and add every row in one transaction.
 */
export async function importAssetsAction(fd: FormData): Promise<AssetImportResponse> {
  try {
    const user = await assertUser("asset:write");
    if (!rateLimit(`assets:import:${user.id}`, 20, 5 * 60_000).ok) return fail("ขอบ่อยเกินไป กรุณารอสักครู่");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return fail("กรุณาเลือกไฟล์ CSV");
    if (file.size > ASSET_IMPORT_MAX_BYTES) return fail("ไฟล์ใหญ่เกิน 8 MB กรุณาแบ่งไฟล์");
    if (!/\.csv$/i.test(file.name)) return fail("รองรับเฉพาะไฟล์ .csv (ใน Excel: บันทึกเป็น → CSV UTF-8)");
    const text = decodeCsv(await file.arrayBuffer());
    if (text === null) return fail("อ่านตัวอักษรในไฟล์ไม่ได้ — ใน Excel ให้บันทึกเป็นชนิด “CSV UTF-8 (Comma delimited)”");

    const s = await getSettings();
    const r = await checkAssetImport(prisma, text, user, s);
    const n = r.rows.length.toLocaleString("th-TH");
    const data: AssetImportResult = {
      total: r.total,
      preview: r.rows.slice(0, MAX_PREVIEW).map(({ line, data: d, categoryName, sectionName }) => ({
        line,
        code: d.assetCode,
        name: d.assetName,
        category: categoryName,
        section: sectionName,
        date: d.acquisitionDate,
        fiscalYear: d.fiscalYear,
        price: d.price,
        status: d.status,
      })),
      value: r.rows.reduce((sum, x) => sum + x.data.price, 0),
      issues: r.issues.slice(0, MAX_ISSUES),
      issueCount: r.issues.length,
      ignored: r.ignored,
      unknownCategories: r.unknownCategories.slice(0, MAX_ISSUES),
      unknownSections: r.unknownSections.slice(0, MAX_ISSUES),
    };
    if (r.problem) return { ok: false, message: r.problem, data };
    if (r.issues.length)
      return { ok: false, message: `พบข้อผิดพลาด ${r.issues.length.toLocaleString("th-TH")} แถว — ยังไม่ได้นำเข้าข้อมูลใด`, data };
    if (fd.get("mode") !== "import") return ok(`ตรวจสอบผ่าน พร้อมนำเข้า ${n} รายการ`, data);

    await importAssets(prisma, r.rows, termsOf(s));
    await logAudit({
      action: "นำเข้าครุภัณฑ์",
      entityType: "ASSET",
      detail: { count: r.rows.length, file: file.name.slice(0, 100), value: data.value },
      actor: user,
    });
    invalidatePublicStats();
    revalidatePath("/admin/assets");
    return ok(`นำเข้าครุภัณฑ์ ${n} รายการแล้ว`, { ...data, imported: true });
  } catch (e) {
    if (e instanceof AssetNumberError) return fail(e.message);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return fail("มีเลขซ้ำกันในไฟล์หรือมีผู้เพิ่มเลขเดียวกันระหว่างนำเข้า — ยังไม่ได้นำเข้าข้อมูลใด กรุณาตรวจสอบไฟล์อีกครั้ง");
    return toActionError(e);
  }
}
