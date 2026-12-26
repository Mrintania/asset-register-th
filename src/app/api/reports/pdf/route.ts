import { withUser } from "@/lib/route";
import { parseFilters } from "@/lib/asset-query";
import { loadReport, logReport } from "@/lib/report";
import { renderAssetReport } from "@/lib/pdf/render";
import { pdfTooLargeMessage } from "@/lib/pdf/limits";

export const GET = withUser<unknown>(
  "asset:read",
  { limit: { key: "report:pdf", max: 10, windowMs: 60_000 } },
  async (req, user) => {
    const url = req.nextUrl;
    const data = await loadReport(parseFilters(Object.fromEntries(url.searchParams)), user);
    const tooLarge = pdfTooLargeMessage(data.total);
    if (tooLarge) {
      return new Response(tooLarge, { status: 422, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const pdf = await renderAssetReport(data);
    await logReport(user, "PDF", data);
    const stamp = new Date().toISOString().slice(0, 10);
    const disposition = url.searchParams.get("download") === "1" ? "attachment" : "inline";
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="asset-report-${stamp}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
