// Asset number patterns (settings page, setup wizard, server allocation).
// Pure functions only: safe to import from client components.

export type NumberPart =
  | { type: "text"; text: string }
  | { type: "category" }
  | { type: "section" }
  | { type: "year2" }
  | { type: "year4" }
  | { type: "seq" };
export type PartType = NumberPart["type"];
export type ResetBy = "year" | "category" | "section";

export interface NumberPattern {
  parts: NumberPart[];
  separator: string;
  /** Minimum length of the running number; it grows past this when full. */
  digits: number;
  /** Start the running number again for each new year / category / section. */
  resetBy: ResetBy[];
}

export interface NumberValues {
  category: string;
  section: string;
  /** Buddhist Era, 4 digits */
  year: number;
}

export const SEPARATORS = ["-", "/", ".", ""] as const;
export const MAX_PARTS = 8;
export const MAX_DIGITS = 8;
export const CODE_MAX = 64; // Asset.assetCode
const TEXT_RE = /^[\p{L}\p{M}\p{N}._-]{1,20}$/u;
const TYPES: PartType[] = ["text", "category", "section", "year2", "year4", "seq"];

export const DEFAULT_PATTERN: NumberPattern = {
  parts: [{ type: "category" }, { type: "year2" }, { type: "seq" }],
  separator: "-",
  digits: 4,
  resetBy: ["year", "category"],
};

const has = (p: NumberPattern, ...t: PartType[]) => p.parts.some((x) => t.includes(x.type));

/** Which "start again" options make sense: only for parts that are in the number. */
export const resetOptions = (p: NumberPattern): ResetBy[] => [
  ...(has(p, "year2", "year4") ? (["year"] as const) : []),
  ...(has(p, "category") ? (["category"] as const) : []),
  ...(has(p, "section") ? (["section"] as const) : []),
];

/** Thai message for the first problem, or null when the pattern can be used. */
export function patternError(p: NumberPattern): string | null {
  if (p.parts.length > MAX_PARTS) return `ใช้ได้ไม่เกิน ${MAX_PARTS} ส่วน`;
  if (p.parts.filter((x) => x.type === "seq").length !== 1) return "ต้องมีเลขลำดับ 1 ส่วน";
  for (const t of ["category", "section"] as const)
    if (p.parts.filter((x) => x.type === t).length > 1) return "ใช้รหัสหมวดหมู่หรือรหัสหน่วยย่อยซ้ำไม่ได้";
  if (p.parts.filter((x) => x.type === "year2" || x.type === "year4").length > 1) return "ใช้ปีงบประมาณได้ 1 ส่วน";
  for (const x of p.parts)
    if (x.type === "text" && !TEXT_RE.test(x.text)) return "คำขึ้นต้น/ข้อความ ใช้ได้เฉพาะตัวอักษร ตัวเลข . _ - ไม่เกิน 20 ตัว และไม่เว้นวรรค";
  if (!(SEPARATORS as readonly string[]).includes(p.separator)) return "ตัวคั่นไม่ถูกต้อง";
  if (!Number.isInteger(p.digits) || p.digits < 1 || p.digits > MAX_DIGITS) return `จำนวนหลักต้องอยู่ระหว่าง 1–${MAX_DIGITS}`;
  // Without a separator a digit next to the running number can't be told apart from it.
  if (p.separator === "") {
    const i = p.parts.findIndex((x) => x.type === "seq");
    if (p.parts.length > i + 1) return "ถ้าไม่ใช้ตัวคั่น เลขลำดับต้องอยู่ท้ายสุด";
  }
  return null;
}

/** Stored JSON → pattern; null when missing or not usable. */
export function parsePattern(json: string): NumberPattern | null {
  try {
    const o = JSON.parse(json) as Partial<NumberPattern> | null;
    if (!o || !Array.isArray(o.parts) || !Array.isArray(o.resetBy)) return null;
    const parts = o.parts.map((x): NumberPart => {
      if (!x || !TYPES.includes(x.type)) throw new Error("part");
      return x.type === "text" ? { type: "text", text: String(x.text ?? "") } : { type: x.type };
    });
    const p: NumberPattern = { parts, separator: String(o.separator ?? ""), digits: Number(o.digits), resetBy: [] };
    p.resetBy = resetOptions(p).filter((r) => o.resetBy!.includes(r));
    return patternError(p) ? null : p;
  } catch {
    return null;
  }
}

function fixed(part: NumberPart, v: NumberValues): string {
  switch (part.type) {
    case "text":
      return part.text;
    case "category":
      return v.category;
    case "section":
      return v.section;
    case "year2":
      return String(v.year % 100).padStart(2, "0");
    case "year4":
      return String(v.year);
    case "seq":
      return "";
  }
}

export const formatNumber = (p: NumberPattern, v: NumberValues, seq: number): string =>
  p.parts.map((x) => (x.type === "seq" ? String(seq).padStart(p.digits, "0") : fixed(x, v))).join(p.separator);

const RESET_OF: Partial<Record<PartType, ResetBy>> = { category: "category", section: "section", year2: "year", year4: "year" };
/** A part whose value doesn't matter for counting: other years etc. share the same sequence. */
const shared = (p: NumberPattern, x: NumberPart) => {
  const r = RESET_OF[x.type];
  return !!r && !p.resetBy.includes(r);
};

/** The text every number in this sequence starts with (for the database filter). */
export function sequencePrefix(p: NumberPattern, v: NumberValues): string {
  let out = "";
  for (const x of p.parts) {
    if (x.type === "seq" || shared(p, x)) break;
    out += fixed(x, v) + p.separator;
  }
  return out;
}

/** Numbers with the same key share one running number. */
export const sequenceKey = (p: NumberPattern, v: NumberValues): string =>
  JSON.stringify(p.parts.map((x) => (shared(p, x) ? null : fixed(x, v))));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** Next running number, given numbers already used anywhere in the register. */
export function nextSeq(p: NumberPattern, v: NumberValues, used: Iterable<string>): number {
  const body = p.parts
    .map((x) => {
      if (x.type === "seq") return "(\\d+)";
      if (!shared(p, x)) return esc(fixed(x, v));
      return x.type === "year2" ? "\\d{2}" : x.type === "year4" ? "\\d{4}" : ".+?";
    })
    .join(esc(p.separator));
  const re = new RegExp(`^${body}$`, "iu");
  let max = 0;
  let overflow = 0;
  for (const code of used) {
    const digits = re.exec(code)?.[1];
    if (!digits) continue;
    // Longer than the pattern allows: normally a hand-typed odd one, which must
    // not make the sequence jump. It only counts once the normal range is full.
    if (digits.length === p.digits) max = Math.max(max, Number(digits));
    else if (digits.length > p.digits && digits[0] !== "0" && digits.length <= MAX_DIGITS + 1) overflow = Math.max(overflow, Number(digits));
  }
  return max === 10 ** p.digits - 1 ? Math.max(max, overflow) + 1 : max + 1;
}
