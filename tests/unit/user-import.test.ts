import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "@/lib/csv";
import { IMPORT_COLUMNS, importHints, parseUserImport } from "@/lib/user-import";
import { DEFAULT_TERMS } from "@/lib/terms";

const sections = [{ id: "s1", code: "COM", locationName: "แผนกวิชาคอมพิวเตอร์" }];
const none = { usernames: new Set<string>(), emails: new Set<string>() };

describe("parseCsv", () => {
  it("handles BOM, quotes, CRLF and blank lines", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n,,\nlast,')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["last", ""],
    ]);
  });

  it("round-trips our own export", () => {
    const rows = [["ชื่อ", "a,b"], ['q"t', "line\nbreak"]];
    expect(parseCsv(toCsv(["h1", "h2"], rows))).toEqual([["h1", "h2"], ...rows]);
  });
});

describe("parseUserImport", () => {
  const file = (...rows: string[][]) => toCsv([...IMPORT_COLUMNS], [importHints(DEFAULT_TERMS), ...rows]);

  it("accepts the template's own examples", () => {
    const r = parseUserImport(
      file(
        ["Somchai.J", "Somchai.J@example.go.th", "ร.ท.", "สมชาย ใจดี", "", "SECTION", "com"],
        ["suda.k", "suda.k@example.go.th", "", "สุดา ขยันงาน", "", "เจ้าหน้าที่พัสดุ", ""],
        ["aud1", "aud1@example.go.th", "", "ผู้ตรวจ", "", "", ""],
      ),
      sections,
      none,
    );
    expect(r.ok).toBe(true);
    expect(r.rows.map((x) => [x.username, x.email, x.role, x.sectionId])).toEqual([
      ["somchai.j", "somchai.j@example.go.th", "SECTION", "s1"],
      ["suda.k", "suda.k@example.go.th", "STAFF", null],
      ["aud1", "aud1@example.go.th", "STAFF", null],
    ]);
    expect(r.rows[0].line).toBe(3);
  });

  it("e-mail is optional: blank, or no column at all", () => {
    const blank = parseUserImport(file(["a.one", "", "", "A", "", "", ""], ["b.two", "", "", "B", "", "", ""]), sections, none);
    expect(blank.ok && blank.rows.map((r) => r.email)).toEqual([null, null]);
    expect(parseUserImport(toCsv(["username", "displayName"], [["a.one", "A"]]), sections, none).ok).toBe(true);
  });

  it("reports every bad row and imports nothing", () => {
    const r = parseUserImport(
      file(
        ["ok.user", "ok@example.go.th", "", "OK", "", "STAFF", ""],
        ["ok.user", "dup@example.go.th", "", "Dup name", "", "STAFF", ""],
        ["x", "not-an-email", "", "", "", "BOSS", ""],
        ["taken", "taken@example.go.th", "", "T", "", "SECTION", "ไม่มีแผนกนี้"],
        ["noemail", "", "", "N", "", "", ""],
      ),
      sections,
      { usernames: new Set(["taken"]), emails: new Set() },
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues.map((i) => i.line)).toEqual([4, 5, 6]);
    expect(r.issues[0].errors).toContain("ชื่อผู้ใช้ซ้ำในไฟล์");
    expect(r.issues[1].errors.length).toBe(4); // username, email, name, role
    expect(r.issues[2].errors).toEqual(["ชื่อผู้ใช้นี้มีในระบบแล้ว", "ไม่พบแผนก “ไม่มีแผนกนี้”"]);
  });

  it("rejects files without the required columns or rows", () => {
    expect(parseUserImport("a,b\n1,2\n", sections, none)).toMatchObject({ ok: false });
    expect(parseUserImport(file(), sections, none)).toMatchObject({ ok: false, message: "ไม่มีข้อมูลผู้ใช้ในไฟล์" });
  });

  it("undoes the formula guard on exported cells", () => {
    const r = parseUserImport(file(["u.one", "u1@example.go.th", "", "-ชื่อ", "", "", ""]), sections, none);
    expect(r.ok && r.rows[0].displayName).toBe("-ชื่อ");
  });
});
