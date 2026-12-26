import "server-only";
import type { Prisma } from "@prisma/client";
import { formatNumber, nextSeq, parsePattern, sequencePrefix, CODE_MAX, type NumberPattern } from "@/lib/asset-number";
import type { Terms } from "@/lib/terms";

/** Why no number can be issued; `field` is the form field to fix. */
export class AssetNumberError extends Error {
  constructor(
    message: string,
    readonly field: "assetCode" | "categoryId" | "locationId" | "fiscalYear" = "assetCode",
  ) {
    super(message);
  }
}

// deleteAsset() replaces a deleted item's code and keeps the original here, so
// its number is never issued again.
const DELETED_PREFIX = "[ลบจากทะเบียน — เลขเดิม ";
export const deletedNote = (code: string, note: string | null) => `${DELETED_PREFIX}${code}]${note ? `\n${note}` : ""}`;
const deletedCode = (note: string | null) =>
  note?.startsWith(DELETED_PREFIX) ? note.slice(DELETED_PREFIX.length).split("\n", 1)[0].replace(/\]$/, "") : "";

export interface NumberInput {
  categoryId: string;
  locationId: string;
  fiscalYear: number | null;
}

async function compute(db: Prisma.TransactionClient, pattern: NumberPattern, d: NumberInput, t: Terms): Promise<string> {
  const uses = (type: string) => pattern.parts.some((p) => p.type.startsWith(type));
  const [category, section] = await Promise.all([
    db.assetCategory.findUnique({ where: { id: d.categoryId }, select: { code: true } }),
    db.assetLocation.findUnique({ where: { id: d.locationId }, select: { code: true } }),
  ]);
  if (uses("category") && !category?.code)
    throw new AssetNumberError(`หมวดหมู่นี้ยังไม่มีรหัส จึงออก${t.assetCode}ไม่ได้ — เพิ่มรหัสที่หน้าหมวดหมู่ หรือพิมพ์เลขเอง`, "categoryId");
  if (uses("section") && !section?.code)
    throw new AssetNumberError(`${t.section}นี้ยังไม่มีรหัส จึงออก${t.assetCode}ไม่ได้ — เพิ่มรหัสที่หน้า${t.section} หรือพิมพ์เลขเอง`, "locationId");
  if (uses("year") && !d.fiscalYear)
    throw new AssetNumberError(`กรุณากรอกปีงบประมาณ เพื่อออก${t.assetCode}`, "fiscalYear");

  const v = { category: category?.code ?? "", section: section?.code ?? "", year: d.fiscalYear ?? 0 };
  const prefix = sequencePrefix(pattern, v);
  const [live, deleted] = await Promise.all([
    db.asset.findMany({ where: { assetCode: { startsWith: prefix } }, select: { assetCode: true } }),
    db.asset.findMany({ where: { deletedAt: { not: null }, note: { startsWith: DELETED_PREFIX + prefix } }, select: { note: true } }),
  ]);
  const gone = deleted.map((a) => deletedCode(a.note));
  let seq = nextSeq(pattern, v, [...live.map((a) => a.assetCode), ...gone]);
  // The database compares codes more loosely than nextSeq() (accents, case).
  for (;;) {
    const code = formatNumber(pattern, v, seq);
    if (code.length > CODE_MAX) throw new AssetNumberError(`${t.assetCode}ที่ได้ยาวเกิน ${CODE_MAX} ตัวอักษร กรุณาปรับรูปแบบ`);
    if (!(await db.asset.count({ where: { assetCode: code } }))) return code;
    seq++;
  }
}

/**
 * Issue the next number. Must run in the transaction that creates the asset:
 * the settings row stays locked until it commits, so people saving at the same
 * moment queue up and each sees the number taken before theirs.
 */
export async function allocateAssetCode(tx: Prisma.TransactionClient, d: NumberInput, t: Terms): Promise<string> {
  // Also the transaction's first read, so its snapshot starts after the lock.
  const rows = await tx.$queryRaw<{ value: string }[]>`SELECT value FROM asset_settings WHERE \`key\` = 'assetNumberPattern' FOR UPDATE`;
  const pattern = parsePattern(rows[0]?.value ?? "");
  if (!pattern) throw new AssetNumberError(`ยังไม่ได้ตั้งรูปแบบ${t.assetCode} กรุณาพิมพ์เลขเอง`);
  return compute(tx, pattern, d, t);
}

/** What allocateAssetCode() would issue now. Reserves nothing. */
export function previewAssetCode(db: Prisma.TransactionClient, json: string, d: NumberInput, t: Terms): Promise<string> {
  const pattern = parsePattern(json);
  if (!pattern) throw new AssetNumberError(`ยังไม่ได้ตั้งรูปแบบ${t.assetCode}`);
  return compute(db, pattern, d, t);
}
