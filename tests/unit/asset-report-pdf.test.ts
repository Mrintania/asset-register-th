// Layout regression test for the Thai asset report (src/lib/pdf).
//
// Line breaking and glyph shaping come from @react-pdf/renderer and its textkit
// and fontkit dependencies, so a dependency bump can break the printed report
// while type-check, lint and the thaiHyphenation unit test stay green
// (4.9.2 did). This renders the real component with the real fonts and checks
// the laid-out lines and glyphs.
//
// The expected values are what @react-pdf/renderer 4.9.0 lays out (the known
// good report). If they change on purpose (layout, font or renderer upgrade),
// render the report, compare it with the previous one by eye, and only then
// update them.
import { cloneElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { beforeAll, describe, expect, it } from "vitest";
import { AssetReportPdf } from "@/lib/pdf/AssetReport";
import { planPages, SINGLE_PAGE_MAX_ROWS } from "@/lib/pdf/paginate";
import type { ReportData, ReportRow } from "@/lib/report";
import { SETTING_DEFAULTS } from "@/lib/settings";

const HEADERS = ["ลำดับ", "รูป", "เลขที่ใบเบิก", "รายการ", "ยี่ห้อ / รุ่น", "วันที่ได้มา", "ราคา (บาท)", "แผนก", "สถานะ"];

/** Cell text → the lines it must wrap into. */
const EXPECTED_LINES: Record<string, string[]> = {
  "เครื่องคอมพิวเตอร์ตั้งโต๊ะสำหรับงานประมวลผลข้อมูล พร้อมเครื่องสำรองไฟฟ้าและจอภาพสำหรับเจ้าหน้าที่ประจำแผนกวิชาการสื่อสาร": ["เครื่องคอมพิวเตอร์ตั้งโต๊ะ", "สำหรับงานประมวลผลข้อมูล ", "พร้อมเครื่องสำรองไฟฟ้าและ", "จอภาพสำหรับเจ้าหน้าที่ประจำ", "แผนกวิชาการสื่อสาร"],
  "เครื่องสูบน้ำ ปั๊มน้ำอัตโนมัติ สำหรับอาคารเรียน": ["เครื่องสูบน้ำ ปั๊มน้ำอัตโนมัติ", " สำหรับอาคารเรียน"],
  "เครื่องคอมพิวเตอร์ตั้งโต๊ะสำหรับงานประมวลผล แบบที่ 1": ["เครื่องคอมพิวเตอร์ตั้งโต๊ะ", "สำหรับงานประมวลผล แบบที่ ", "1"],
  "โต๊ะทำงานเหล็กพร้อมเก้าอี้บุนวมสำหรับเจ้าหน้าที่ประจำแผนก": ["โต๊ะทำงานเหล็กพร้อมเก้าอี้บุ", "นวมสำหรับเจ้าหน้าที่ประจำ", "แผนก"],
  "เครื่องปรับอากาศแบบแยกส่วน ชนิดติดผนัง ขนาด 18,000 บีทียู": ["เครื่องปรับอากาศแบบแยกส่วน", " ชนิดติดผนัง ขนาด 18,000 ", "บีทียู"],
  "ตู้เก็บเอกสารบานเลื่อนกระจก": ["ตู้เก็บเอกสารบานเลื่อนกระจก"],
  "Mitsubishi / WP-205": ["Mitsubishi /", " WP-205"],
  "15 ม.ค. 2567": ["15 ม.ค.", " 2567"],
  "แผนกวิชาการสื่อสารประเภทสาย": ["แผนกวิชาการ", "สื่อสารประเภท", "สาย"],
  "แผนกเตรียมการ": ["แผนกเตรียม", "การ"],
  "ฝ่ายสนับสนุนการศึกษา": ["ฝ่ายสนับสนุน", "การศึกษา"],
  "ใช้งานได้": ["ใช้งานได้"],
  "ชำรุด": ["ชำรุด"],
  "รอจำหน่าย": ["รอจำหน่าย"],
};

/**
 * Text → "glyphId:xAdvance:xOffset:yOffset" for each glyph. TH Sarabun New has
 * separate glyph ids for raised and left-shifted vowel and tone marks, so the
 * ids show which variant was chosen, and their order.
 */
const EXPECTED_GLYPHS: Record<string, string[]> = {
  "ลำดับ": [
    "250:5.1:0:0", "264:4.28:0:0", "233:5.26:0:0", "262:-0.09:0:0", "239:5.79:0:0",
  ],
  "ปั๊มน้ำ": [
    "240:5.56:0:0", "358:0:0:0", "363:0:0:0", "246:5.2:0:0", "238:5.46:0:0", "282:0:0:0",
    "264:4.11:0:0",
  ],
  "สำหรับน้ำใจ": [
    "255:5.33:0:0", "264:4.42:0:0", "256:5.98:0:0", "248:4.51:0:0", "262:0:0:0", "239:5.99:0:0",
    "238:5.88:0:0", "282:0:0:0", "264:4.42:0:0", "276:3.11:0:0", "221:5.14:0:0",
  ],
  "ปู่ฟ้าฝึกป้อง": [
    "240:5.99:0:0", "270:0:0:0", "347:0:0:0", "244:6.26:0:0", "348:0:0:0", "263:4.42:0:0",
    "242:5.33:0:0", "345:0:0:0", "214:5.4:0:0", "240:5.99:0:0", "348:0:0:0", "258:5.42:0:0",
    "220:4.12:0:0",
  ],
  "กตัญญูฐานที่ตั้ง": [
    "214:5.4:0:0", "234:5.47:0:0", "262:0:0:0", "226:7.27:0:0", "357:7.17:0:0", "270:0:0:0",
    "229:4.8:0:0", "263:4.42:0:0", "238:5.88:0:0", "236:6.02:0:0", "266:0:0:0", "281:0:0:0",
    "234:5.47:0:0", "262:0:0:0", "282:0:0:0", "220:4.12:0:0",
  ],
};

const LONG_NAME = Object.keys(EXPECTED_LINES)[0];
const NAMES = Object.keys(EXPECTED_LINES).slice(1, 6);
const LOCATIONS = ["แผนกวิชาการสื่อสารประเภทสาย", "แผนกเตรียมการ", "ฝ่ายสนับสนุนการศึกษา"];
const STATUSES = ["ใช้งานได้", "ชำรุด", "รอจำหน่าย"];

function sampleReport(rowCount = 80): ReportData {
  const rows: ReportRow[] = Array.from({ length: rowCount }, (_, i) => ({
    no: i + 1,
    id: `row-${i}`,
    requisitionNo: "",
    assetCode: `7440-001-${String(i + 1).padStart(4, "0")}/67`,
    // Two long names put the sample near a page boundary, so taller rows add a page.
    assetName: i < 2 ? LONG_NAME : NAMES[i % NAMES.length],
    categoryName: "ครุภัณฑ์สำนักงาน",
    brandModel: i % 2 ? "Mitsubishi / WP-205" : "ปั๊มน้ำ",
    serialNumber: "",
    acquisitionDate: new Date("2024-01-15T00:00:00Z"),
    fiscalYear: 2567,
    price: 12500,
    fundingSource: "",
    requisitionUnit: "",
    locationName: LOCATIONS[i % LOCATIONS.length],
    responsiblePerson: "",
    status: STATUSES[i % STATUSES.length],
    condition: "",
    thumbFileName: null,
    imageFileName: null,
    verificationCode: "",
  }));
  return {
    rows,
    total: rows.length,
    truncated: false,
    totalValue: 1_000_000,
    filterText: "ทั้งหมด",
    settings: {
      ...SETTING_DEFAULTS,
      // Short single-line texts that exercise Thai mark placement.
      preparedByPosition: "สำหรับน้ำใจ",
      inspectedByPosition: "ปู่ฟ้าฝึกป้อง",
      approvedByPosition: "กตัญญูฐานที่ตั้ง",
    },
    fiscalYear: 2569,
    printedAt: new Date("2026-12-01T03:00:00Z"),
  };
}

// The subset of react-pdf's internal layout tree that the test reads.
interface Glyph {
  id: number;
  codePoints: number[];
}
interface Line {
  string: string;
  runs: { glyphs: Glyph[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] }[];
}
interface LayoutNode {
  type: string;
  value?: string;
  children?: LayoutNode[];
  lines?: Line[];
  box?: { top: number; left: number; width: number; height: number };
  props?: { fixed?: boolean };
}
interface TextBlock {
  source: string;
  lines: Line[];
}

const textOf = (n: LayoutNode): string => (n.type === "TEXT_INSTANCE" ? (n.value ?? "") : (n.children ?? []).map(textOf).join(""));

function textBlocks(n: LayoutNode): TextBlock[] {
  if (n.type === "TEXT") return [{ source: textOf(n), lines: n.lines ?? [] }];
  return (n.children ?? []).flatMap(textBlocks);
}

/** Renders the real component and returns the PDF with react-pdf's laid-out tree. */
async function renderReport(data: ReportData, pages?: ReportRow[][]): Promise<{ pdf: Buffer; layout: LayoutNode | undefined }> {
  let layout: LayoutNode | undefined;
  // onRender's layout data is internal to react-pdf: if an upgrade drops or
  // reshapes it, these tests fail and need a new way to read the lines.
  const doc = cloneElement(AssetReportPdf({ data, thumbs: new Map(), pages }) as React.ReactElement<DocumentProps>, {
    onRender: (info: unknown) => {
      layout = (info as { _INTERNAL__LAYOUT__DATA_?: LayoutNode })._INTERNAL__LAYOUT__DATA_;
    },
  });
  const pdf = await renderToBuffer(doc);
  return { pdf, layout };
}

const A4_HEIGHT = 841.89;

/** The footer is the page's last element: where it sits and what it says. */
function footerOf(page: LayoutNode) {
  const footer = page.children!.at(-1)!;
  return {
    text: footer.children!.map((c) => c.lines?.map((l) => l.string).join("|")),
    // Distance from the bottom edge of the page to the bottom of the footer.
    bottomGap: Number((A4_HEIGHT - footer.box!.top - footer.box!.height).toFixed(0)),
    height: footer.box!.height,
  };
}

/** Every page must show the footer, at the bottom, one line high, numbered "i / N". */
function expectFooters(layout: LayoutNode | undefined) {
  const pages = layout?.children ?? [];
  pages.forEach((page, i) => {
    const { text, bottomGap, height } = footerOf(page);
    expect(text, `page ${i + 1}`).toEqual([SETTING_DEFAULTS.systemName, `หน้า ${i + 1} / ${pages.length}`]);
    expect(bottomGap, `page ${i + 1}`).toBe(16);
    expect(height, `page ${i + 1}`).toBeLessThan(20);
  });
}

let sample: LayoutNode | undefined;
let pageCount = 0;
let blocks: TextBlock[] = [];

/** Every distinct way `source` was laid out, as lists of line strings. */
const layoutsOf = (source: string) => [
  ...new Map(
    blocks.filter((b) => b.source === source).map((b) => b.lines.map((l) => l.string)).map((l) => [JSON.stringify(l), l]),
  ).values(),
];

const glyphsOf = (line: Line) =>
  line.runs.flatMap((r) =>
    r.glyphs.map((g, i) => {
      const p = r.positions[i];
      return [g.id, ...[p.xAdvance, p.xOffset, p.yOffset].map((v) => Number(v.toFixed(2)))].join(":");
    }),
  );

describe("asset report PDF Thai layout", () => {
  beforeAll(async () => {
    sample = (await renderReport(sampleReport())).layout;
    pageCount = sample?.children?.length ?? 0;
    blocks = sample ? textBlocks(sample) : [];
  }, 60_000);

  it("keeps every column header on one line, on every page", () => {
    for (const header of HEADERS) {
      expect(blocks.filter((b) => b.source === header).length, header).toBe(pageCount);
      expect(layoutsOf(header), header).toEqual([[header]]);
    }
  });

  it("never inserts a hyphen", () => {
    expect(blocks.length).toBeGreaterThan(500);
    const hyphens = (s: string) => s.split("-").length - 1;
    const added = blocks.filter((b) => {
      const glyphHyphens = b.lines.flatMap((l) => l.runs.flatMap((r) => r.glyphs)).filter((g) => g.codePoints.includes(0x2d));
      return glyphHyphens.length > hyphens(b.source) || hyphens(b.lines.map((l) => l.string).join("")) > hyphens(b.source);
    });
    expect([...new Set(added.map((b) => b.lines.map((l) => l.string).join(" | ")))]).toEqual([]);
  });

  it("breaks lines only at spaces or Thai word boundaries", () => {
    const segmenter = new Intl.Segmenter("th", { granularity: "word" });
    // NFKC on both sides, so a renderer that splits sara am (ำ) still lines up.
    const nfkc = (s: string) => s.normalize("NFKC");
    const bad = new Set<string>();
    let breaks = 0;
    for (const { source, lines } of blocks) {
      const text = nfkc(source);
      const boundaries = new Set<number>();
      let end = 0;
      for (const { segment } of segmenter.segment(source)) boundaries.add((end += nfkc(segment).length));
      let cursor = 0;
      lines.forEach((line, i) => {
        let part = nfkc(line.string).trim();
        if (!text.includes(part, cursor)) part = part.replace(/-$/, ""); // inserted hyphen: reported above
        const at = text.indexOf(part, cursor);
        if (i > 0) {
          breaks++;
          if (at < 0 || !(/\s/.test(text[at - 1]) || /\s/.test(text[at]) || boundaries.has(at)))
            bad.add(lines.map((l) => l.string).join(" | "));
        }
        cursor = Math.max(cursor, at + part.length);
      });
    }
    expect(breaks).toBeGreaterThan(100);
    expect([...bad]).toEqual([]);
  });

  it("wraps table cells at the expected places", () => {
    for (const [source, lines] of Object.entries(EXPECTED_LINES)) expect(layoutsOf(source), source).toEqual([lines]);
  });

  it.each(Object.entries(EXPECTED_GLYPHS))("shapes %s with the expected glyphs and positions", (source, glyphs) => {
    const block = blocks.find((b) => b.source === source);
    expect(block?.lines).toHaveLength(1);
    expect(glyphsOf(block!.lines[0])).toEqual(glyphs);
  });

  it("fits the 80-row sample on 7 pages", () => {
    expect(pageCount).toBe(7);
  });

  it("prints the footer and page number on every page", () => {
    expectFooters(sample);
  });
});

/** Positions and lines of everything on each page apart from the footer. */
function bodyOf(layout: LayoutNode | undefined) {
  const dump = (n: LayoutNode): unknown => {
    // The table block (it holds the fixed column header) draws nothing itself,
    // and react-pdf stretches it to the page bottom only where it split it.
    const isTable = !n.props?.fixed && n.children?.some((c) => c.props?.fixed);
    const box = n.box && [n.box.top, n.box.left, n.box.width, isTable ? 0 : n.box.height];
    return [n.type, n.value, box?.map((v) => Number(v.toFixed(1))), n.lines?.map((l) => l.string), n.children?.map(dump)];
  };
  return (layout?.children ?? []).map((page) => page.children!.slice(0, -1).map(dump));
}

describe("large asset report PDF", () => {
  // Past SINGLE_PAGE_MAX_ROWS the rows are split into one <Page> per page. Both
  // paths must print the same report. The one-<Page> render also guards the
  // 1.5.9 bug: "unsupported number" at about 10 pages, because the footer's
  // line height was multiplied by its font size again on every page.
  const data = sampleReport(200);
  // Rows of different heights, so page breaks fall unevenly.
  data.rows.forEach((r, i) => {
    if (i % 7 === 0) r.assetName = LONG_NAME;
  });
  let single: LayoutNode | undefined;
  let split: LayoutNode | undefined;
  let pages: ReportRow[][] = [];

  beforeAll(async () => {
    single = (await renderReport(data)).layout;
    pages = await planPages(data);
    split = (await renderReport(data, pages)).layout;
  }, 180_000);

  it("splits every row, in order, into one group per printed page", () => {
    expect(data.rows.length).toBeGreaterThan(SINGLE_PAGE_MAX_ROWS);
    expect(pages.flat()).toEqual(data.rows);
    expect(pages.length).toBeGreaterThan(10);
    // The last group may spill the totals and signatures onto one more page.
    expect((split?.children?.length ?? 0) - pages.length).toBeLessThanOrEqual(1);
  });

  it("lays the split report out like the single-page-element one", () => {
    expect(split?.children?.length).toBe(single?.children?.length);
    expect(bodyOf(split)).toEqual(bodyOf(single));
  });

  it("prints the footer and page number on every page", () => {
    expectFooters(single);
    expectFooters(split);
  });

  it("leaves short reports to a single <Page>", async () => {
    const short = sampleReport(SINGLE_PAGE_MAX_ROWS);
    expect(await planPages(short)).toEqual([short.rows]);
  });
});
