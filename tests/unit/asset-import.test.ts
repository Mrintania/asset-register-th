import { describe, expect, it } from "vitest";
import { ASSET_IMPORT_MAX_ROWS, assetTemplate, parseAssetImport, readDate, type AssetImportContext } from "@/lib/asset-import";
import { DEFAULT_PATTERN } from "@/lib/asset-number";
import { decodeCsv, parseCsvRows, toCsv } from "@/lib/csv";
import { SETTING_DEFAULTS, type Settings } from "@/lib/settings";

const ctx: AssetImportContext = {
  terms: { assetCode: "เลขครุภัณฑ์", section: "กลุ่มงาน" },
  autoNumber: false,
  pattern: null,
  categories: [
    { id: "c1", code: "COM", name: "คอมพิวเตอร์" },
    { id: "c2", code: null, name: "โต๊ะ เก้าอี้" },
  ],
  sections: [
    { id: "s1", code: "HR", name: "บุคคล" },
    { id: "s2", code: "A1", name: "คลัง" },
    { id: "s3", code: "A2", name: "คลัง" },
  ],
};
const HEAD = ["เลขครุภัณฑ์", "ชื่อครุภัณฑ์", "หมวดหมู่", "กลุ่มงาน", "วันที่ได้มา", "ราคา", "สถานะ", "สภาพ"];
const parse = (rows: string[][], over: Partial<AssetImportContext> = {}, head = HEAD) => parseAssetImport(toCsv(head, rows), { ...ctx, ...over });

describe("reading the file", () => {
  it("decodes UTF-8 (with BOM) and Thai Excel's windows-874, refuses the rest", () => {
    const utf8 = new TextEncoder().encode("\ufeffก,ข");
    expect(decodeCsv(utf8.buffer as ArrayBuffer)).toBe("ก,ข");
    expect(decodeCsv(new Uint8Array([0xa1, 0xe9, 0x2c, 0x41]).buffer)).toBe("ก้,A");
    expect(decodeCsv(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0xff]).buffer)).toBeNull(); // .xlsx renamed
    expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x01, 0x0e]).buffer)).toBeNull(); // UTF-16
  });

  it("numbers rows as the spreadsheet does, blank rows included", () => {
    expect(parseCsvRows('a\n\n"b\nb"\nc').map((r) => r.line)).toEqual([1, 3, 4]);
  });

  it.each([
    ["31/1/2568", "2025-01-31"],
    ["1-10-2024", "2024-10-01"],
    ["๕/๑๒/๒๕๖๗", "2024-12-05"],
    ["2568-02-03", "2025-02-03"],
    ["1 ต.ค. 67", "2024-10-01"],
    ["15 สิงหาคม 2560", "2017-08-15"],
    ["29/2/2567", "2024-02-29"],
    ["31/2/2568", null],
    ["1/31/2024", null],
    ["1/2/67", null], // CE or BE? Not guessed.
    ["1/1/0067", null],
    ["ปี 2560", null],
  ])("date %s → %s", (input, out) => expect(readDate(input)).toBe(out));
});

describe("parseAssetImport", () => {
  it("reads a normal row by name or code, with Thai labels", () => {
    const r = parse([["7440-1", "โน้ตบุ๊ก", "com", " บุคคล ", "31/10/2567", "25,900.50", "ชำรุด", "ชำรุด"]]);
    expect(r.issues).toEqual([]);
    expect(r.rows[0].data).toMatchObject({ assetCode: "7440-1", categoryId: "c1", locationId: "s1", price: 25900.5, status: "DAMAGED", condition: "POOR", fiscalYear: 2568 });
  });

  it("defaults blanks and dashes", () => {
    const r = parse([["1", "ก", "COM", "HR", "-", "-", "", "-"]]);
    expect(r.issues).toEqual([]);
    expect(r.rows[0].data).toMatchObject({ acquisitionDate: null, fiscalYear: null, price: 0, status: "ACTIVE", condition: "GOOD" });
  });

  it("reports every problem with its row", () => {
    const r = parse([
      ["A-1", "ดี", "COM", "HR", "", "", "", ""],
      ["a-1", "ซ้ำ", "COM", "HR", "", "", "", ""],
      ["", "", "รถ", "คลัง", "32/1/2568", "x", "หาย", ""],
    ]);
    expect(r.issues.map((i) => [i.line, i.errors.length])).toEqual([[3, 1], [4, 7]]);
    expect(r.issues[0].errors[0]).toContain("ซ้ำกับแถว 2");
    expect(r.issues[1].errors.join()).toContain("ตรงกับหลายรายการ");
    expect(r.unknownCategories).toEqual(["รถ"]);
    expect(r.unknownSections).toEqual([]);
  });

  it("names the columns it leaves out", () => {
    expect(parse([["1", "ก", "COM", "HR", "x"]], {}, ["เลขครุภัณฑ์", "ชื่อครุภัณฑ์", "หมวดหมู่", "กลุ่มงาน", "ผู้ขาย"]).ignored).toEqual(["ผู้ขาย"]);
  });

  it("needs the main columns, and rows, and not too many", () => {
    expect(parse([["1"]], {}, ["เลขครุภัณฑ์"]).problem).toContain("ชื่อครุภัณฑ์, หมวดหมู่, กลุ่มงาน");
    expect(parse([]).problem).toContain("ไม่มีข้อมูล");
    expect(parse(Array.from({ length: ASSET_IMPORT_MAX_ROWS + 1 }, (_, i) => [String(i), "ก", "COM", "HR"])).problem).toContain("แบ่งไฟล์");
  });

  it("automatic numbers: blank is fine unless the pattern can't be filled", () => {
    const auto = { autoNumber: true, pattern: DEFAULT_PATTERN };
    expect(parse([["", "ก", "COM", "HR", "1/1/2568"]], auto).issues).toEqual([]);
    expect(parse([["", "ก", "COM", "HR", ""]], auto).issues[0].errors[0]).toContain("ปีงบประมาณ");
    expect(parse([["", "ก", "โต๊ะ เก้าอี้", "HR", "1/1/2568"]], auto).issues[0].errors[0]).toContain("ยังไม่มีรหัส");
    expect(parse([["", "ก", "COM", "HR", ""]]).issues[0].errors[0]).toContain("กรุณากรอกเลขครุภัณฑ์");
  });

  it.each([["เลขที่ใบเบิก", "แผนก"], ["เลขครุภัณฑ์", "หน่วย"]])("its own template (%s, %s) has a place for every column", (termAssetCode, termSection) => {
    const [header, hints] = assetTemplate({ ...SETTING_DEFAULTS, termAssetCode, termSection } as Settings);
    const r = parseAssetImport(toCsv(header, [hints]), { ...ctx, terms: { assetCode: termAssetCode, section: termSection } });
    expect(r.problem).toBe("ไม่มีข้อมูลครุภัณฑ์ในไฟล์"); // hints skipped, nothing missing
    expect(r.ignored).toEqual([]);
  });

  it("reads this system's own report back, sections called หน่วย included", () => {
    const head = ["ลำดับ", "เลขครุภัณฑ์", "เลขที่ใบเบิก", "ชื่อครุภัณฑ์", "หมวดหมู่", "ยี่ห้อ/รุ่น", "หน่วยที่เบิก", "หน่วยที่เบิก", "รหัสตรวจสอบ"];
    const r = parse([["1", "=X", "บ.1", "ก", "COM", "Lenovo / M70s", "กอง", "HR", "K"]], { terms: { assetCode: "เลขครุภัณฑ์", section: "หน่วย" } }, head);
    expect(r.rows[0].data).toMatchObject({ assetCode: "=X", requisitionNo: "บ.1", brand: "Lenovo", model: "M70s", requisitionUnit: "กอง", locationId: "s1" });
    expect(r.ignored).toEqual(["ลำดับ", "รหัสตรวจสอบ"]);
  });
});
