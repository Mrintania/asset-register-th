import "server-only";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { money, optDate, optStr, reqStr } from "@/lib/fields";
import { ASSET_CONDITIONS, ASSET_STATUSES } from "@/lib/labels";
import type { Terms } from "@/lib/terms";

// Field rules shared by the asset form and the CSV import.

export const assetSchema = (t: Terms, autoNumber = false) =>
  z.object({
    // Blank = issue one (new assets, when automatic numbering is on).
    assetCode: autoNumber ? z.string().trim().max(64, "ยาวเกิน 64 ตัวอักษร").default("") : reqStr(t.assetCode, 64),
    // Absent when the form doesn't show it: then the stored value is kept.
    requisitionNo: z.string().trim().max(64, "ยาวเกิน 64 ตัวอักษร").transform((v) => v || null).optional(),
    assetName: reqStr("ชื่อครุภัณฑ์", 255),
    categoryId: z.string().min(1, "กรุณาเลือกหมวดหมู่"),
    requisitionUnit: optStr(),
    locationId: z.string().min(1, `กรุณาเลือก${t.section}ที่เบิก`),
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

export type AssetInput = z.infer<ReturnType<typeof assetSchema>>;

export function assetData(d: AssetInput) {
  return {
    ...d,
    status: d.status as Prisma.AssetCreateInput["status"],
    condition: d.condition as Prisma.AssetCreateInput["condition"],
    price: new Prisma.Decimal(d.price),
  };
}
