import "server-only";
import { createElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import sharp from "sharp";
import type { ReportData } from "@/lib/report";
import { readStoredFile } from "@/lib/storage";
import { mapLimit, Semaphore } from "@/lib/async";
import { AssetReportPdf } from "./AssetReport";
import { planPages } from "./paginate";

// A long report holds every thumbnail plus the layout tree in memory
// (PDF_MAX_ROWS in limits.ts caps it). One render at a time (two more may
// wait) keeps the 512 MB process from being OOM-killed by a burst of report
// clicks; extra requests get a 503.
const renders = new Semaphore(1, 2);

// Printed 40 pt wide, so 120 px is about 216 dpi. The stored 320 px thumbnails
// made a long PDF about three times bigger and pushed the process past 512 MB.
export const PDF_THUMB_PX = 120;

async function pdfThumb(name: string): Promise<Buffer | null> {
  const stored = await readStoredFile(name);
  if (!stored) return null;
  return sharp(stored)
    .resize(PDF_THUMB_PX, PDF_THUMB_PX, { fit: "cover" })
    .jpeg({ quality: 76, mozjpeg: true })
    .toBuffer();
}

/** Thumbnails read in parallel (bounded) instead of one blocking read per row. */
async function loadThumbs(data: ReportData): Promise<Map<string, Buffer>> {
  const names = [...new Set(data.rows.map((r) => r.thumbFileName).filter((n): n is string => !!n))];
  const bufs = await mapLimit(names, 16, (n) => pdfThumb(n).catch(() => null));
  const out = new Map<string, Buffer>();
  names.forEach((n, i) => bufs[i] && out.set(n, bufs[i]!));
  return out;
}

export function renderAssetReport(data: ReportData): Promise<Buffer> {
  return renders.run(async () => {
    const pages = await planPages(data);
    const thumbs = await loadThumbs(data);
    const el = createElement(AssetReportPdf, { data, thumbs, pages }) as unknown as React.ReactElement<DocumentProps>;
    return renderToBuffer(el);
  });
}
