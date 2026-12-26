import { describe, expect, it } from "vitest";
import { DEFAULT_PATTERN, formatNumber, nextSeq, parsePattern, patternError, sequencePrefix, type NumberPattern } from "@/lib/asset-number";

const v = { category: "7440", section: "001", year: 2569 };
const pat = (p: Partial<NumberPattern>): NumberPattern => ({ ...DEFAULT_PATTERN, ...p });

describe("asset number patterns", () => {
  it("builds the documented examples", () => {
    expect(formatNumber(pat({ parts: [{ type: "text", text: "กษ" }, { type: "category" }, { type: "year2" }, { type: "seq" }] }), v, 1)).toBe("กษ-7440-69-0001");
    expect(formatNumber(pat({ parts: [{ type: "text", text: "IT" }, { type: "year4" }, { type: "seq" }], separator: "/", digits: 5 }), v, 15)).toBe("IT/2569/00015");
    expect(formatNumber(pat({ parts: [{ type: "category" }, { type: "section" }, { type: "seq" }], separator: "." }), v, 1)).toBe("7440.001.0001");
  });

  it("starts again only for the parts chosen", () => {
    const used = ["7440-69-0007", "7440-68-0012", "9999-69-0030"];
    expect(nextSeq(pat({ resetBy: ["year", "category"] }), v, used)).toBe(8);
    expect(nextSeq(pat({ resetBy: ["category"] }), v, used)).toBe(13);
    expect(nextSeq(pat({ resetBy: ["year"] }), v, used)).toBe(31);
    expect(nextSeq(pat({ resetBy: [] }), v, used)).toBe(31);
  });

  it("ignores numbers of another shape, and grows past the digits when full", () => {
    expect(nextSeq(pat({}), v, ["7440-69-20260001", "7440-69-01", "x7440-69-0009", "7440-69-0009-A"])).toBe(1);
    expect(nextSeq(pat({}), v, ["7440-69-9999"])).toBe(10000);
    expect(nextSeq(pat({}), v, ["7440-69-9999", "7440-69-10000"])).toBe(10001);
  });

  it("filters the database by the fixed start only", () => {
    expect(sequencePrefix(pat({ resetBy: ["year", "category"] }), v)).toBe("7440-69-");
    expect(sequencePrefix(pat({ resetBy: ["category"] }), v)).toBe("7440-");
    expect(sequencePrefix(pat({ resetBy: [] }), v)).toBe("");
  });

  it("rejects patterns that can't give unique, readable numbers", () => {
    expect(patternError(DEFAULT_PATTERN)).toBeNull();
    expect(patternError(pat({ parts: [{ type: "category" }] }))).toContain("เลขลำดับ");
    expect(patternError(pat({ parts: [{ type: "seq" }, { type: "seq" }] }))).toContain("เลขลำดับ");
    expect(patternError(pat({ parts: [{ type: "text", text: "a b" }, { type: "seq" }] }))).toContain("เว้นวรรค");
    expect(patternError(pat({ parts: [{ type: "seq" }, { type: "year2" }], separator: "" }))).toContain("ท้ายสุด");
    expect(patternError(pat({ digits: 0 }))).toContain("จำนวนหลัก");
    for (const bad of ["", "null", "{}", '{"parts":[{"type":"x"}],"resetBy":[]}', '{"parts":[null],"resetBy":[]}']) expect(parsePattern(bad)).toBeNull();
  });

  it("drops a reset choice whose part is not in the number", () => {
    const p = parsePattern(JSON.stringify(pat({ parts: [{ type: "seq" }], resetBy: ["year", "category"] })));
    expect(p?.resetBy).toEqual([]);
  });
});
