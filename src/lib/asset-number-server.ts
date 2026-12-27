import "server-only";
import type { Prisma } from "@prisma/client";
import { CODE_MAX, formatNumber, nextSeq, parsePattern, sequenceKey, sequencePrefix, type NumberPattern } from "@/lib/asset-number";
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

type Coded = { code: string | null } | null | undefined;

/** Why this pattern can't number an item with these values, or null. */
export function numberProblem(pattern: NumberPattern, category: Coded, section: Coded, year: number | null, t: Terms): AssetNumberError | null {
  const uses = (type: string) => pattern.parts.some((p) => p.type.startsWith(type));
  if (uses("category") && !category?.code)
    return new AssetNumberError(`หมวดหมู่นี้ยังไม่มีรหัส จึงออก${t.assetCode}ไม่ได้ — เพิ่มรหัสที่หน้าหมวดหมู่ หรือพิมพ์เลขเอง`, "categoryId");
  if (uses("section") && !section?.code)
    return new AssetNumberError(`${t.section}นี้ยังไม่มีรหัส จึงออก${t.assetCode}ไม่ได้ — เพิ่มรหัสที่หน้า${t.section} หรือพิมพ์เลขเอง`, "locationId");
  if (uses("year") && !year) return new AssetNumberError(`กรุณากรอกปีงบประมาณ เพื่อออก${t.assetCode}`, "fiscalYear");
  return null;
}

/**
 * Next free number for each item asked for, in order. The register is read once
 * per sequence, then counted on from there, so thousands of items stay cheap.
 */
function numberer(db: Prisma.TransactionClient, pattern: NumberPattern, t: Terms) {
  const once = <T>(load: (id: string) => Promise<T>) => {
    const seen = new Map<string, Promise<T>>();
    return (id: string) => seen.get(id) ?? seen.set(id, load(id)).get(id)!;
  };
  const category = once((id) => db.assetCategory.findUnique({ where: { id }, select: { code: true } }));
  const section = once((id) => db.assetLocation.findUnique({ where: { id }, select: { code: true } }));
  const sequences = new Map<string, { used: string[]; seq: number }>();
  // Two sequences can still spell the same number (codes "a" and "A").
  const issued = new Set<string>();

  return async (d: NumberInput): Promise<string> => {
    const [c, l] = await Promise.all([category(d.categoryId), section(d.locationId)]);
    const problem = numberProblem(pattern, c, l, d.fiscalYear, t);
    if (problem) throw problem;
    const v = { category: c?.code ?? "", section: l?.code ?? "", year: d.fiscalYear ?? 0 };
    const key = sequenceKey(pattern, v);
    let s = sequences.get(key);
    if (!s) {
      const prefix = sequencePrefix(pattern, v);
      const [live, deleted] = await Promise.all([
        db.asset.findMany({ where: { assetCode: { startsWith: prefix } }, select: { assetCode: true } }),
        db.asset.findMany({ where: { deletedAt: { not: null }, note: { startsWith: DELETED_PREFIX + prefix } }, select: { note: true } }),
      ]);
      const used = [...live.map((a) => a.assetCode), ...deleted.map((a) => deletedCode(a.note))];
      s = { used, seq: nextSeq(pattern, v, used) };
      sequences.set(key, s);
    }
    // The database compares codes more loosely than nextSeq() (accents, case).
    for (;;) {
      const code = formatNumber(pattern, v, s.seq);
      if (code.length > CODE_MAX) throw new AssetNumberError(`${t.assetCode}ที่ได้ยาวเกิน ${CODE_MAX} ตัวอักษร กรุณาปรับรูปแบบ`);
      s.used.push(code);
      // Out of digits: longer numbers may already exist, so look again.
      s.seq = s.seq === 10 ** pattern.digits - 1 ? nextSeq(pattern, v, s.used) : s.seq + 1;
      if (issued.has(code.toLowerCase()) || (await db.asset.count({ where: { assetCode: code } }))) continue;
      issued.add(code.toLowerCase());
      return code;
    }
  };
}

/**
 * Lock numbering until the transaction ends, and return the function that issues
 * numbers. Call it before the transaction reads anything else: its snapshot then
 * starts after the lock, so it sees every number committed before.
 */
export async function lockNumbering(tx: Prisma.TransactionClient, t: Terms): Promise<(d: NumberInput) => Promise<string>> {
  const rows = await tx.$queryRaw<{ value: string }[]>`SELECT value FROM asset_settings WHERE \`key\` = 'assetNumberPattern' FOR UPDATE`;
  const pattern = parsePattern(rows[0]?.value ?? "");
  if (!pattern) throw new AssetNumberError(`ยังไม่ได้ตั้งรูปแบบ${t.assetCode} กรุณาพิมพ์เลขเอง`);
  return numberer(tx, pattern, t);
}

/**
 * Issue the next number. Must run in the transaction that creates the asset:
 * the settings row stays locked until it commits, so people saving at the same
 * moment queue up and each sees the number taken before theirs.
 */
export async function allocateAssetCode(tx: Prisma.TransactionClient, d: NumberInput, t: Terms): Promise<string> {
  return (await lockNumbering(tx, t))(d);
}

/** What allocateAssetCode() would issue now. Reserves nothing. */
export function previewAssetCode(db: Prisma.TransactionClient, json: string, d: NumberInput, t: Terms): Promise<string> {
  const pattern = parsePattern(json);
  if (!pattern) throw new AssetNumberError(`ยังไม่ได้ตั้งรูปแบบ${t.assetCode}`);
  return numberer(db, pattern, t)(d);
}
