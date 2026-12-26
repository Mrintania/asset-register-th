import { withUser } from "@/lib/route";
import { getTerms } from "@/lib/settings";
import { toCsv } from "@/lib/csv";
import { IMPORT_COLUMNS, importHints } from "@/lib/user-import";

/** Blank import template: header, a hint row (skipped on import), two examples. */
export const GET = withUser<unknown>("user:manage", { limit: { key: "users:template", max: 30, windowMs: 60_000 } }, async () => {
  const csv = toCsv(
    [...IMPORT_COLUMNS],
    [
      importHints(await getTerms()),
      ["somchai.j", "somchai.j@example.go.th", "นาย", "สมชาย ใจดี", "เจ้าหน้าที่ฝ่ายไอที", "SECTION", "ฝ่ายไอที"],
      ["suda.k", "suda.k@example.go.th", "นางสาว", "สุดา ขยันงาน", "เจ้าหน้าที่พัสดุ", "STAFF", ""],
    ],
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="user-import-template.csv"',
      "Cache-Control": "no-store",
    },
  });
});
