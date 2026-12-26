// react-pdf lays out all the remaining rows again at every page break, so the
// time for one long <Page> grows with the square of its rows (1,000 rows took
// about 4 minutes). For long reports this finds the page breaks a few pages at
// a time, then AssetReportPdf gets one <Page> per page, which grows linearly.
import { cloneElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import type { ReportData, ReportRow } from "@/lib/report";
import { AssetReportPdf } from "./AssetReport";

/** Up to here a single <Page> is about as fast, so it is left to react-pdf. */
export const SINGLE_PAGE_MAX_ROWS = 150;
/** Rows laid out at a time: more than fit on one page (about 16). */
const CHUNK_ROWS = 30;

interface LayoutNode {
  props?: { fixed?: boolean };
  children?: LayoutNode[];
}

/** Rows on each laid-out page. The table is the block holding the fixed column header. */
function rowsPerPage(layout: LayoutNode): number[] {
  return (layout.children ?? []).map((page) => {
    const table = page.children?.find((n) => !n.props?.fixed && n.children?.some((c) => c.props?.fixed));
    return table?.children?.filter((c) => !c.props?.fixed).length ?? 0;
  });
}

async function layOut(data: ReportData, continued: boolean): Promise<number[]> {
  let layout: LayoutNode | undefined;
  // Thumbnails are left out: the placeholder takes exactly the same space.
  const doc = cloneElement(AssetReportPdf({ data, thumbs: new Map(), continued }) as React.ReactElement<DocumentProps>, {
    // Internal to react-pdf (pinned in package.json); the layout test covers it.
    onRender: (info: unknown) => {
      layout = (info as { _INTERNAL__LAYOUT__DATA_?: LayoutNode })._INTERNAL__LAYOUT__DATA_;
    },
  });
  await renderToBuffer(doc);
  const counts = layout ? rowsPerPage(layout).filter((n) => n > 0) : [];
  if (!counts.length) throw new Error("react-pdf gave no layout data to find the report's page breaks");
  return counts;
}

/** The rows of each page, in order, for AssetReportPdf's `pages`. */
export async function planPages(data: ReportData): Promise<ReportRow[][]> {
  const { rows } = data;
  if (rows.length <= SINGLE_PAGE_MAX_ROWS) return [rows];

  const pages: ReportRow[][] = [];
  let at = 0;
  let size = CHUNK_ROWS;
  while (at < rows.length) {
    const chunk = rows.slice(at, at + size);
    const counts = await layOut({ ...data, rows: chunk }, at > 0);
    // A chunk's last page may have room for rows beyond the chunk: redo it.
    if (at + chunk.length < rows.length) counts.pop();
    if (!counts.length) {
      size *= 2;
      continue;
    }
    for (const n of counts) {
      pages.push(rows.slice(at, at + n));
      at += n;
    }
    // Let other requests run between chunks.
    await new Promise((resolve) => setImmediate(resolve));
  }
  return pages;
}
