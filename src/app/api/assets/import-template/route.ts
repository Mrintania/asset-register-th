import { assetTemplate } from "@/lib/asset-import";
import { toCsv } from "@/lib/csv";
import { withUser } from "@/lib/route";
import { getSettings } from "@/lib/settings";

/** Blank asset import file, with this organisation's own headings. */
export const GET = withUser<unknown>("asset:write", { limit: { key: "assets:template", max: 30, windowMs: 60_000 } }, async () => {
  const [header, hints] = assetTemplate(await getSettings());
  return new Response(toCsv(header, [hints]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="asset-import-template.csv"',
      "Cache-Control": "no-store",
    },
  });
});
