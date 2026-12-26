import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";

describe("CSV export", () => {
  it("starts with a UTF-8 BOM and uses CRLF", () => {
    const csv = toCsv(["ชื่อ"], [["เครื่องพิมพ์"]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toBe("﻿ชื่อ\r\nเครื่องพิมพ์\r\n");
  });

  it("quotes commas, quotes and newlines", () => {
    expect(csvCell('โต๊ะ "ใหญ่", 2 ตัว')).toBe('"โต๊ะ ""ใหญ่"", 2 ตัว"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
  });

  it("neutralises spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@SUM")).toBe("'@SUM");
  });
});
