import { withUser } from "@/lib/route";
import { toCsv } from "@/lib/csv";
import { IMPORT_COLUMNS, IMPORT_HINTS } from "@/lib/user-import";

/** Blank import template: header, a hint row (skipped on import), two examples. */
export const GET = withUser<unknown>("user:manage", { limit: { key: "users:template", max: 30, windowMs: 60_000 } }, async () => {
  const csv = toCsv(
    [...IMPORT_COLUMNS],
    [
      IMPORT_HINTS,
      ["somchai.j", "somchai.j@signalschool.ac.th", "ร.ท.", "สมชาย ใจดี", "ประจำแผนกวิชาคอมพิวเตอร์", "SECTION", "แผนกวิชาคอมพิวเตอร์"],
      ["suda.k", "suda.k@signalschool.ac.th", "จ.ส.อ.", "สุดา ขยันงาน", "เจ้าหน้าที่พัสดุ", "STAFF", ""],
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
