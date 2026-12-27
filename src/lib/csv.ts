// RFC 4180 CSV with a UTF-8 BOM so Excel opens Thai correctly (SRS §5.5.2).

/** Escape one cell; neutralise spreadsheet formula injection (=, +, -, @, tab, CR). */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/**
 * Parse RFC 4180 CSV (quoted fields, "" escapes, CRLF/LF, optional BOM).
 * Excel's "CSV UTF-8" output and our own template both round-trip. A leading
 * apostrophe added by csvCell() to defuse formulas is NOT removed here —
 * callers trim it per column if they accept such values.
 */
export const parseCsv = (text: string): string[][] => parseCsvRows(text).map((r) => r.cells);

/** As parseCsv(), with the row number the spreadsheet shows (blank rows count). */
export function parseCsvRows(text: string): { line: number; cells: string[] }[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  // Drop blank lines (Excel leaves trailing ",,,," rows too).
  return rows.map((cells, n) => ({ line: n + 1, cells })).filter((r) => r.cells.some((c) => c.trim() !== ""));
}

/**
 * Bytes of an uploaded CSV → text; null when it is neither UTF-8 nor Thai ANSI.
 * Excel on Thai Windows saves plain "CSV" as windows-874.
 */
export function decodeCsv(bytes: ArrayBuffer): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    const text = new TextDecoder("windows-874").decode(bytes);
    // Unassigned bytes and control characters: some other encoding, or not text.
    return /[\uFFFD\u0000-\u0008\u0080-\u009F]/.test(text) || !/[\u0E00-\u0E7F]/.test(text) ? null : text;
  }
}

/** A cell as typed: trimmed, without the apostrophe csvCell() adds. */
export const cleanCell = (v: string | undefined) => (v ?? "").trim().replace(/^'(?=[=+\-@])/, "");
