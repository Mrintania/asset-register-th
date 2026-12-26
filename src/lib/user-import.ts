import "server-only";
import type { Role } from "@prisma/client";
import { parseCsv } from "@/lib/csv";
import { ROLE_LABEL, ROLES } from "@/lib/labels";
import { DEFAULT_TERMS, roleLabel, type Terms } from "@/lib/terms";
import { optEmail, usernameSchema } from "@/lib/user-input";

// Bulk user import (admin). CSV only — Excel opens and saves the template as
// "CSV UTF-8". Passwords are deliberately NOT a column: a spreadsheet of
// plaintext passwords is a leak waiting to happen. Each imported user gets an
// e-mail, then sets a password from an invite link or signs in with Google.

export const IMPORT_MAX_ROWS = 500;
export const IMPORT_MAX_BYTES = 512 * 1024;

const HINT_MARK = "ชื่อผู้ใช้ (a-z 0-9 . _ -) *";

/** Template header row, in order. The Thai hint row below it is skipped on import. */
export const IMPORT_COLUMNS = ["username", "email", "rank", "displayName", "position", "role", "section"] as const;
export const importHints = (t: Terms) => [
  HINT_MARK,
  "อีเมล *",
  "ยศ/คำนำหน้า",
  "ชื่อ สกุล *",
  "ตำแหน่ง",
  `บทบาท: ${ROLES.join(" / ")} (ว่าง = STAFF)`,
  `${t.section} (รหัสหรือชื่อ) — เฉพาะ SECTION`,
];

export interface ImportSection {
  id: string;
  code: string | null;
  locationName: string;
}

export interface ImportRow {
  line: number;
  username: string;
  email: string;
  rank: string | null;
  displayName: string;
  position: string | null;
  role: Role;
  sectionId: string | null;
  sectionName: string | null;
}

export interface ImportIssue {
  line: number;
  username: string;
  errors: string[];
}

export type ImportParse =
  | { ok: true; rows: ImportRow[] }
  | { ok: false; message: string; issues: ImportIssue[]; rows: ImportRow[] };

const clean = (v: string | undefined) => (v ?? "").trim().replace(/^'(?=[=+\-@])/, "");
const opt = (v: string, max: number) => (v ? v.slice(0, max) : null);

function parseRole(v: string, t: Terms): Role | null {
  if (!v) return "STAFF";
  const up = v.toUpperCase();
  if ((ROLES as string[]).includes(up)) return up as Role;
  const byLabel = (Object.entries(ROLE_LABEL) as [Role, string][]).find(([role, label]) => label === v || roleLabel(role, t) === v);
  return byLabel?.[0] ?? null;
}

/**
 * Validate the whole file. Checks inside the file (duplicates) and against
 * the database (`taken` usernames/e-mails, existing sections). Nothing is
 * written here.
 */
export function parseUserImport(
  text: string,
  sections: ImportSection[],
  taken: { usernames: Set<string>; emails: Set<string> },
  t: Terms = DEFAULT_TERMS,
): ImportParse {
  const table = parseCsv(text);
  if (table.length === 0) return { ok: false, message: "ไฟล์ว่างเปล่า", issues: [], rows: [] };

  const header = table[0].map((h) => clean(h).replace(/\s+/g, "").toLowerCase());
  const idx = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, header.indexOf(c.toLowerCase())])) as Record<
    (typeof IMPORT_COLUMNS)[number],
    number
  >;
  const missing = (["username", "email", "displayName"] as const).filter((c) => idx[c] < 0);
  if (missing.length)
    return { ok: false, message: `ไม่พบคอลัมน์ ${missing.join(", ")} — กรุณาใช้ไฟล์ Template ของระบบ`, issues: [], rows: [] };

  // line = row number as Excel shows it (header is row 1; blank rows aside).
  const body = table
    .slice(1)
    .map((r, i) => ({ r, line: i + 2 }))
    .filter(({ r }) => clean(r[idx.username]) !== HINT_MARK);
  if (body.length === 0) return { ok: false, message: "ไม่มีข้อมูลผู้ใช้ในไฟล์", issues: [], rows: [] };
  if (body.length > IMPORT_MAX_ROWS)
    return { ok: false, message: `นำเข้าได้ครั้งละไม่เกิน ${IMPORT_MAX_ROWS} คน (ไฟล์มี ${body.length})`, issues: [], rows: [] };

  const byKey = new Map<string, ImportSection>();
  for (const s of sections) {
    byKey.set(s.locationName.trim().toLowerCase(), s);
    if (s.code) byKey.set(s.code.trim().toLowerCase(), s);
  }

  const seenUser = new Set<string>();
  const seenEmail = new Set<string>();
  const rows: ImportRow[] = [];
  const issues: ImportIssue[] = [];

  for (const { r, line } of body) {
    const get = (c: (typeof IMPORT_COLUMNS)[number]) => (idx[c] >= 0 ? clean(r[idx[c]]) : "");
    const errors: string[] = [];

    const un = usernameSchema.safeParse(get("username"));
    const username = un.success ? un.data : get("username").toLowerCase();
    if (!un.success) errors.push(un.error.issues[0].message);
    else if (seenUser.has(username)) errors.push("ชื่อผู้ใช้ซ้ำในไฟล์");
    else if (taken.usernames.has(username)) errors.push("ชื่อผู้ใช้นี้มีในระบบแล้ว");

    const em = optEmail.safeParse(get("email"));
    const email = em.success ? em.data : null;
    if (!em.success) errors.push(em.error.issues[0].message);
    else if (!email) errors.push("กรุณากรอกอีเมล");
    else if (seenEmail.has(email)) errors.push("อีเมลซ้ำในไฟล์");
    else if (taken.emails.has(email)) errors.push("อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว");

    const displayName = get("displayName");
    if (!displayName) errors.push("กรุณากรอกชื่อ สกุล");
    else if (displayName.length > 191) errors.push("ชื่อ สกุลยาวเกิน 191 ตัวอักษร");

    const role = parseRole(get("role"), t);
    if (!role) errors.push(`บทบาท “${get("role")}” ไม่ถูกต้อง (ใช้ ${ROLES.join(", ")})`);

    let section: ImportSection | null = null;
    const sectionKey = get("section");
    if (role === "SECTION" && sectionKey) {
      section = byKey.get(sectionKey.toLowerCase()) ?? null;
      if (!section) errors.push(`ไม่พบ${t.section} “${sectionKey}”`);
    }

    seenUser.add(username);
    if (email) seenEmail.add(email);
    if (errors.length) issues.push({ line, username: get("username") || "(ว่าง)", errors });
    else
      rows.push({
        line,
        username,
        email: email!,
        rank: opt(get("rank"), 64),
        displayName,
        position: opt(get("position"), 191),
        role: role!,
        sectionId: section?.id ?? null,
        sectionName: section?.locationName ?? null,
      });
  }

  if (issues.length) return { ok: false, message: `พบข้อผิดพลาด ${issues.length} แถว — ยังไม่ได้นำเข้าข้อมูลใด`, issues, rows };
  return { ok: true, rows };
}
