import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { assetData, assetSchema, type AssetInput } from "@/lib/asset-input";
import { parsePattern, type NumberPattern } from "@/lib/asset-number";
import { lockNumbering, numberProblem } from "@/lib/asset-number-server";
import { cleanCell, parseCsvRows } from "@/lib/csv";
import { ASSET_CONDITIONS, ASSET_STATUSES, CONDITION_LABEL, STATUS_LABEL } from "@/lib/labels";
import { sectionScope, type ScopeUser } from "@/lib/scope";
import type { Settings } from "@/lib/settings";
import { DEFAULT_TERMS, showsRequisitionNo, termsOf, type Terms } from "@/lib/terms";
import { newVerificationCode } from "@/lib/verification";

// Bulk asset import from an existing register. Columns are found by their
// heading, in any order, so the CSV this system exports can be read back too.

export const ASSET_IMPORT_MAX_ROWS = 5000;
export const ASSET_IMPORT_MAX_BYTES = 8 * 1024 * 1024;

type Field = keyof AssetInput;
type Column = { field: Field; heading: string; also?: string[]; hint: string };

const HINT_MARK = "[คำอธิบาย ลบแถวนี้ได้]";
/** The report prints brand and model in one column: "Lenovo / M70s". */
const BRAND_MODEL = "ยี่ห้อ/รุ่น";

function columns(t: Terms, auto: boolean): Column[] {
  return [
    { field: "assetName", heading: "ชื่อครุภัณฑ์", also: ["รายการ", "ชื่อรายการ"], hint: `${HINT_MARK} ต้องกรอก` },
    { field: "assetCode", heading: t.assetCode, also: ["เลขครุภัณฑ์", "หมายเลขครุภัณฑ์", "รหัสครุภัณฑ์"], hint: auto ? "ว่าง = ระบบออกเลขให้" : "ต้องกรอก ห้ามซ้ำ" },
    ...(showsRequisitionNo(t) ? [{ field: "requisitionNo" as const, heading: "เลขที่ใบเบิก", hint: "" }] : []),
    { field: "categoryId", heading: "หมวดหมู่", hint: "ต้องกรอก ชื่อหรือรหัสที่มีในระบบ" },
    // Before the section: an organisation may call its sections "หน่วย".
    { field: "requisitionUnit", heading: "หน่วยที่เบิก", hint: "" },
    { field: "locationId", heading: t.section, also: [`${t.section}ที่เบิก`, DEFAULT_TERMS.section, `${DEFAULT_TERMS.section}ที่เบิก`], hint: "ต้องกรอก ชื่อหรือรหัสที่มีในระบบ" },
    { field: "brand", heading: "ยี่ห้อ", hint: "" },
    { field: "model", heading: "รุ่น", hint: "" },
    { field: "serialNumber", heading: "หมายเลขเครื่อง", also: ["Serial Number", "S/N"], hint: "" },
    { field: "acquisitionDate", heading: "วันที่ได้มา", hint: "วัน/เดือน/ปี เช่น 31/1/2568" },
    { field: "fiscalYear", heading: "ปีงบประมาณ", also: ["ปีงบประมาณ (พ.ศ.)"], hint: "พ.ศ. ว่าง = คิดจากวันที่ได้มา" },
    { field: "price", heading: "ราคา (บาท)", also: ["ราคา", "มูลค่า", "ราคาต่อหน่วย"], hint: "เช่น 25900.00" },
    { field: "fundingSource", heading: "แหล่งเงิน", also: ["แหล่งงบประมาณ"], hint: "" },
    { field: "responsiblePerson", heading: "ผู้รับผิดชอบ", hint: "" },
    { field: "status", heading: "สถานะ", hint: `${ASSET_STATUSES.map((s) => STATUS_LABEL[s]).join(" / ")} (ว่าง = ${STATUS_LABEL.ACTIVE})` },
    { field: "condition", heading: "สภาพ", hint: `${ASSET_CONDITIONS.map((c) => CONDITION_LABEL[c]).join(" / ")} (ว่าง = ${CONDITION_LABEL.GOOD})` },
    { field: "note", heading: "หมายเหตุ", hint: "" },
  ];
}

/** Heading row and the explanation row under it (skipped on import). */
export function assetTemplate(s: Settings): string[][] {
  const cols = columns(termsOf(s), s.assetNumberMode === "auto");
  return [cols.map((c) => c.heading), cols.map((c) => c.hint)];
}

// ─── Reading cells ───────────────────────────────────────────────────────────

const key = (v: string) => v.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const arabic = (v: string) => v.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50));
const MONTHS = [
  ["ม.ค.", "มกราคม"], ["ก.พ.", "กุมภาพันธ์"], ["มี.ค.", "มีนาคม"], ["เม.ย.", "เมษายน"], ["พ.ค.", "พฤษภาคม"], ["มิ.ย.", "มิถุนายน"],
  ["ก.ค.", "กรกฎาคม"], ["ส.ค.", "สิงหาคม"], ["ก.ย.", "กันยายน"], ["ต.ค.", "ตุลาคม"], ["พ.ย.", "พฤศจิกายน"], ["ธ.ค.", "ธันวาคม"],
];

/**
 * A date the way Thai registers write it → yyyy-mm-dd (CE); null when it can't
 * be read. Always day before month; years from 2400 are Buddhist Era.
 */
export function readDate(input: string): string | null {
  const v = arabic(input).trim();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  const named = /^(\d{1,2})\s*([ก-๙.]+?)\s*(\d{4}|\d{2})$/.exec(v);
  if (iso) [y, m, d] = iso.slice(1).map(Number);
  else if (dmy) [d, m, y] = dmy.slice(1).map(Number);
  else if (named) {
    d = Number(named[1]);
    m = MONTHS.findIndex((names) => names.includes(named[2])) + 1;
    // Two digits after a Thai month name can only be Buddhist Era.
    y = Number(named[3]) + (named[3].length === 2 ? 2500 : 0);
  } else return null;
  if (y >= 2400) y -= 543;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 2156 || m < 1 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** Buddhist fiscal year (Oct–Sep) of a yyyy-mm-dd date. */
const fiscalYearOf = (iso: string) => String(Number(iso.slice(0, 4)) + 543 + (Number(iso.slice(5, 7)) >= 10 ? 1 : 0));

function readChoice<T extends string>(v: string, labels: Record<T, string>, blank: T): string {
  if (!v) return blank;
  const found = (Object.entries(labels) as [T, string][]).find(([k, label]) => label === v || k === v.toUpperCase());
  return found?.[0] ?? v;
}

// ─── Whole file ──────────────────────────────────────────────────────────────

export interface Named {
  id: string;
  code: string | null;
  name: string;
}

export interface AssetImportContext {
  terms: Terms;
  /** Issue numbers for rows without one, with this pattern. */
  autoNumber: boolean;
  pattern: NumberPattern | null;
  categories: Named[];
  sections: Named[];
}

export interface AssetImportRow {
  line: number;
  data: AssetInput;
  categoryName: string;
  sectionName: string;
}

export interface AssetImportIssue {
  line: number;
  name: string;
  errors: string[];
}

export interface AssetImportParse {
  /** Set when the file as a whole can't be used. */
  problem?: string;
  total: number;
  rows: AssetImportRow[];
  issues: AssetImportIssue[];
  /** Headings with no place in the register; their data is left out. */
  ignored: string[];
  unknownCategories: string[];
  unknownSections: string[];
}

/** Find by name or code. A text that fits two different entries is refused, not guessed. */
function lookup(list: Named[]) {
  const map = new Map<string, Named | "many">();
  for (const x of list)
    for (const k of new Set([key(x.name), ...(x.code ? [key(x.code)] : [])])) map.set(k, map.has(k) ? "many" : x);
  return (v: string) => map.get(key(v));
}

/**
 * Compare numbers about as loosely as the database's unique index does: case,
 * accents and Thai tone marks don't count.
 */
export const codeKey = (code: string) => code.normalize("NFKD").replace(/[\u0300-\u036f\u0e47-\u0e4e]/g, "").trim().toLowerCase();

/** Validate the whole file without touching the database. */
export function parseAssetImport(text: string, ctx: AssetImportContext): AssetImportParse {
  const t = ctx.terms;
  const out: AssetImportParse = { total: 0, rows: [], issues: [], ignored: [], unknownCategories: [], unknownSections: [] };
  const [head, ...rest] = parseCsvRows(text);
  if (!head) return { ...out, problem: "ไฟล์ว่างเปล่า" };

  const cols = columns(t, ctx.autoNumber);
  const headings = head.cells.map((h) => key(cleanCell(h)));
  const at = new Map<Field, number>();
  const taken = new Set<number>();
  for (const c of cols) {
    for (const h of [c.heading, ...(c.also ?? [])]) {
      const i = headings.findIndex((x, n) => x === key(h) && !taken.has(n));
      if (i < 0) continue;
      at.set(c.field, i);
      taken.add(i);
      break;
    }
  }
  const brandModel = at.has("brand") || at.has("model") ? -1 : headings.indexOf(key(BRAND_MODEL));
  if (brandModel >= 0) taken.add(brandModel);
  out.ignored = head.cells.map(cleanCell).filter((h, i) => h && !taken.has(i));

  const required: Field[] = ["assetName", "categoryId", "locationId", ...(ctx.autoNumber ? [] : (["assetCode"] as const))];
  const missing = cols.filter((c) => required.includes(c.field) && !at.has(c.field)).map((c) => c.heading);
  if (missing.length) return { ...out, problem: `ไม่พบคอลัมน์ ${missing.join(", ")} — แถวแรกของไฟล์ต้องเป็นหัวคอลัมน์ตามไฟล์ตัวอย่างของระบบ` };

  const nameAt = at.get("assetName")!;
  const body = rest.filter((r) => !cleanCell(r.cells[nameAt]).startsWith(HINT_MARK));
  out.total = body.length;
  if (!body.length) return { ...out, problem: "ไม่มีข้อมูลครุภัณฑ์ในไฟล์" };
  if (body.length > ASSET_IMPORT_MAX_ROWS)
    return { ...out, problem: `นำเข้าได้ครั้งละไม่เกิน ${ASSET_IMPORT_MAX_ROWS.toLocaleString("th-TH")} รายการ (ไฟล์มี ${body.length.toLocaleString("th-TH")}) กรุณาแบ่งไฟล์` };

  const schema = assetSchema(t, ctx.autoNumber);
  const findCategory = lookup(ctx.categories);
  const findSection = lookup(ctx.sections);
  const unknown = { categoryId: new Map<string, string>(), locationId: new Map<string, string>() };
  const firstLine = new Map<string, number>();
  const headingOf = new Map(cols.map((c) => [c.field as string, c.heading]));

  for (const { line, cells } of body) {
    const errors: string[] = [];
    const get = (f: Field) => {
      const v = at.has(f) ? cleanCell(cells[at.get(f)!]) : "";
      return v === "-" ? "" : v; // how registers mark "none"
    };
    const raw: Record<string, string> = Object.fromEntries(cols.map((c) => [c.field, get(c.field)]));
    if (brandModel >= 0) {
      const [brand, ...model] = cleanCell(cells[brandModel]).split(" / ");
      raw.brand = brand === "-" ? "" : brand;
      raw.model = model.join(" / ");
    }

    const find = (field: "categoryId" | "locationId", by: ReturnType<typeof lookup>): Named | null => {
      const v = raw[field];
      raw[field] = "";
      if (!v) {
        errors.push(`กรุณากรอก${headingOf.get(field)}`);
        return null;
      }
      const hit = by(v);
      if (hit && hit !== "many") {
        raw[field] = hit.id;
        return hit;
      }
      if (hit) errors.push(`${headingOf.get(field)} “${v}” ตรงกับหลายรายการในระบบ กรุณาใช้รหัสแทนชื่อ`);
      else {
        errors.push(`ไม่พบ${headingOf.get(field)} “${v}” ในระบบ`);
        unknown[field].set(key(v), v);
      }
      return null;
    };
    const category = find("categoryId", findCategory);
    const section = find("locationId", findSection);

    if (raw.acquisitionDate) {
      const iso = readDate(raw.acquisitionDate);
      if (!iso) errors.push(`วันที่ได้มา “${raw.acquisitionDate}” อ่านไม่ได้ ใช้ วัน/เดือน/ปี 4 หลัก เช่น 31/1/2568`);
      raw.acquisitionDate = iso ?? "";
    }
    raw.fiscalYear = arabic(raw.fiscalYear) || (raw.acquisitionDate ? fiscalYearOf(raw.acquisitionDate) : "");
    raw.price = arabic(raw.price).replace(/\s*(บาท|฿)$/, "");
    raw.status = readChoice(raw.status, STATUS_LABEL, "ACTIVE");
    raw.condition = readChoice(raw.condition, CONDITION_LABEL, "GOOD");

    const parsed = schema.safeParse(raw);
    if (!parsed.success)
      for (const i of parsed.error.issues) {
        const f = String(i.path[0]);
        if (f === "categoryId" || f === "locationId") continue; // reported above
        errors.push(i.message.startsWith("กรุณา") ? i.message : `${headingOf.get(f) ?? f}: ${i.message}`);
      }

    const code = raw.assetCode;
    if (code) {
      const k = codeKey(code);
      const first = firstLine.get(k);
      if (first) errors.push(`${t.assetCode} “${code}” ซ้ำกับแถว ${first}`);
      else firstLine.set(k, line);
    } else if (ctx.autoNumber && category && section) {
      const p = ctx.pattern && numberProblem(ctx.pattern, category, section, Number(raw.fiscalYear) || null, t);
      if (p) errors.push(p.message);
    }

    if (errors.length || !parsed.success) out.issues.push({ line, name: raw.assetName || "(ไม่มีชื่อ)", errors });
    else out.rows.push({ line, data: parsed.data, categoryName: category!.name, sectionName: section!.name });
  }
  out.unknownCategories = [...unknown.categoryId.values()];
  out.unknownSections = [...unknown.locationId.values()];
  return out;
}

// ─── Database ────────────────────────────────────────────────────────────────

const CHUNK = 500;
function chunks<T>(list: T[]): T[][] {
  return Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));
}

/** Categories and sections `user` may import into (demo ones disappear when demo data is cleared). */
export async function importTargets(db: PrismaClient, user: ScopeUser): Promise<{ categories: Named[]; sections: Named[] }> {
  const [categories, sections] = await Promise.all([
    db.assetCategory.findMany({ where: { isDemo: false }, orderBy: { categoryName: "asc" }, select: { id: true, code: true, categoryName: true } }),
    db.assetLocation.findMany({
      where: { AND: [{ isDemo: false }, sectionScope(user)] },
      orderBy: { locationName: "asc" },
      select: { id: true, code: true, locationName: true },
    }),
  ]);
  return {
    categories: categories.map((c) => ({ id: c.id, code: c.code, name: c.categoryName })),
    sections: sections.map((l) => ({ id: l.id, code: l.code, name: l.locationName })),
  };
}

/** parseAssetImport() against this register: what `user` may use, and numbers already taken. */
export async function checkAssetImport(db: PrismaClient, text: string, user: ScopeUser, s: Settings): Promise<AssetImportParse> {
  const terms = termsOf(s);
  const r = parseAssetImport(text, {
    terms,
    autoNumber: s.assetNumberMode === "auto",
    pattern: parsePattern(s.assetNumberPattern),
    ...(await importTargets(db, user)),
  });

  const taken = new Set<string>();
  for (const part of chunks(r.rows.filter((x) => x.data.assetCode)))
    for (const a of await db.asset.findMany({ where: { assetCode: { in: part.map((x) => x.data.assetCode) } }, select: { assetCode: true } }))
      taken.add(codeKey(a.assetCode));
  if (taken.size) {
    r.rows = r.rows.filter((x) => {
      if (!x.data.assetCode || !taken.has(codeKey(x.data.assetCode))) return true;
      r.issues.push({ line: x.line, name: x.data.assetName, errors: [`${terms.assetCode} “${x.data.assetCode}” มีอยู่แล้วในทะเบียน`] });
      return false;
    });
    r.issues.sort((a, b) => a.line - b.line);
  }
  return r;
}

/** Add every row, or none. Rows without a number get the next ones, in file order. */
export async function importAssets(db: PrismaClient, rows: AssetImportRow[], t: Terms): Promise<void> {
  const typed = rows.filter((r) => r.data.assetCode);
  const blank = rows.filter((r) => !r.data.assetCode);
  const insert = async (tx: Prisma.TransactionClient, list: AssetImportRow[]) => {
    for (const part of chunks(list))
      await tx.asset.createMany({ data: part.map((r) => ({ ...assetData(r.data), verificationCode: newVerificationCode() })) });
  };
  await db.$transaction(
    async (tx) => {
      const issue = blank.length ? await lockNumbering(tx, t) : null;
      // First, so that new numbers continue after the ones in the file.
      await insert(tx, typed);
      if (!issue) return;
      const numbered: AssetImportRow[] = [];
      for (const r of blank) numbered.push({ ...r, data: { ...r.data, assetCode: await issue(r.data) } });
      await insert(tx, numbered);
    },
    { maxWait: 15_000, timeout: 120_000 },
  );
}
