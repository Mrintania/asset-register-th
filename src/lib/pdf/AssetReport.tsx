import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { reportSignatures, type ReportData, type ReportRow } from "@/lib/report";
import { termsOf } from "@/lib/terms";
import { money, thaiDate, thaiDateLong } from "@/lib/thai-date";
import { thaiBahtText } from "@/lib/thai-baht-text";
import { thaiHyphenation } from "./thai-break";

// TH Sarabun New — the standard Thai government document font. Files live in
// public/fonts so the standalone bundle carries them (deploy copies public/).
const FONT_DIR = path.join(process.cwd(), "public", "fonts");
let registered = false;
function ensureFonts() {
  if (registered) return;
  Font.register({
    family: "THSarabunNew",
    fonts: [
      { src: path.join(FONT_DIR, "THSarabunNew.ttf") },
      { src: path.join(FONT_DIR, "THSarabunNew-Bold.ttf"), fontWeight: "bold" },
    ],
  });
  Font.registerHyphenationCallback(thaiHyphenation);
  registered = true;
}

// "code" and "loc" are headed with the organisation's own words.
// A4 portrait = 595.28pt wide; 28pt margins → 539pt of table.
const COLS = [
  { key: "no", label: "ลำดับ", w: 26, align: "center" },
  { key: "img", label: "รูป", w: 46, align: "center" },
  { key: "code", label: "", w: 76, align: "left" },
  { key: "name", label: "รายการ", w: 112, align: "left" },
  { key: "bm", label: "ยี่ห้อ / รุ่น", w: 68, align: "left" },
  { key: "date", label: "วันที่ได้มา", w: 50, align: "center" },
  { key: "price", label: "ราคา (บาท)", w: 56, align: "right" },
  { key: "loc", label: "", w: 60, align: "left" },
  { key: "status", label: "สถานะ", w: 45, align: "center" },
] as const;
type ColKey = (typeof COLS)[number]["key"];
const COL = Object.fromEntries(COLS.map((c) => [c.key, c])) as Record<ColKey, (typeof COLS)[number]>;

const s = StyleSheet.create({
  page: { fontFamily: "THSarabunNew", fontSize: 13, paddingTop: 28, paddingBottom: 40, paddingHorizontal: 28, lineHeight: 1.25 },
  center: { textAlign: "center" },
  title: { fontSize: 20, fontWeight: "bold", textAlign: "center", lineHeight: 1.4, marginBottom: 2 },
  org: { fontSize: 16, textAlign: "center", lineHeight: 1.35 },
  meta: { fontSize: 13, textAlign: "center", color: "#333" },
  // Borders live on cells, not the table box: a box that breaks across pages
  // would draw its left edge down to the bottom margin.
  table: { marginTop: 10 },
  tableContinued: { marginTop: 0 },
  row: { flexDirection: "row" },
  th: {
    borderTop: "0.75pt solid #000",
    borderRight: "0.75pt solid #000",
    borderBottom: "0.75pt solid #000",
    padding: 3,
    fontWeight: "bold",
    backgroundColor: "#e9eef5",
    textAlign: "center",
    justifyContent: "center",
  },
  first: { borderLeft: "0.75pt solid #000" },
  td: { borderRight: "0.75pt solid #000", borderBottom: "0.5pt solid #000", padding: 3, justifyContent: "center" },
  thumb: { width: 40, height: 40, objectFit: "cover", alignSelf: "center" },
  noImg: { width: 40, height: 40, backgroundColor: "#eef1f5", alignSelf: "center", justifyContent: "center" },
  summary: { marginTop: 8, flexDirection: "row", justifyContent: "flex-end", fontSize: 14 },
  sigs: { marginTop: 36, flexDirection: "row", justifyContent: "space-between" },
  sig: { width: 165, alignItems: "center", fontSize: 14 },
  // lineHeight 0 = the font's own line height, and it must stay 0. react-pdf
  // 4.9.0 resolves styles again on every page relayout, multiplying a unitless
  // lineHeight by the font size each time. The page number is laid out again on
  // every page, so with the inherited 1.25 its line grew until the footer sat
  // far above the page (invisible) and, at about 10 pages, pdfkit threw
  // "unsupported number". 0 is the one value that survives the multiplication.
  footer: { position: "absolute", bottom: 16, left: 28, right: 28, flexDirection: "row", justifyContent: "space-between", fontSize: 11, color: "#555", lineHeight: 0 },
});

function Sig({ role, name, position }: { role: string; name: string; position: string }) {
  return (
    <View style={s.sig} wrap={false}>
      <Text>ลงชื่อ ......................................................</Text>
      <Text style={{ marginTop: 4 }}>( {name || "......................................................"} )</Text>
      <Text>{position || "ตำแหน่ง ......................................................"}</Text>
      <Text style={{ fontWeight: "bold", marginTop: 2 }}>{role}</Text>
      <Text>วันที่ ........ / ........ / ........</Text>
    </View>
  );
}

/**
 * `thumbs`: thumbnail bytes by file name, preloaded by render.ts (no I/O during layout).
 *
 * `pages` splits the rows into one `<Page>` each, as found by paginate.ts, for
 * long reports. By default all rows go in a single `<Page>` that react-pdf
 * breaks itself. A `<Page>` still flows onto more pages if its rows overflow.
 * `continued`: the first row is not the first row of the report.
 */
export function AssetReportPdf({
  data,
  thumbs,
  pages = [data.rows],
  continued = false,
}: {
  data: ReportData;
  thumbs: Map<string, Buffer>;
  pages?: ReportRow[][];
  continued?: boolean;
}) {
  ensureFonts();
  const st = data.settings;
  const t = termsOf(st);
  return (
    <Document title="บัญชีรายการครุภัณฑ์" author={st.organizationName} creator={st.systemName} language="th">
      {pages.map((rows, p) => (
        <Page key={p} size="A4" orientation="portrait" style={s.page}>
          <View fixed>
            <Text style={s.title}>บัญชีรายการครุภัณฑ์</Text>
            <Text style={s.org}>{st.organizationName}</Text>
            <Text style={s.meta}>
              ประจำปีงบประมาณ พ.ศ. {data.fiscalYear} · พิมพ์เมื่อ {thaiDateLong(data.printedAt)}
            </Text>
            <Text style={s.meta}>เงื่อนไข: {data.filterText}</Text>
          </View>

          {/* The gap above the table belongs to the first page of the report only. */}
          <View style={[s.table, continued || p > 0 ? s.tableContinued : {}]}>
            <View style={s.row} fixed>
              {COLS.map((c) => (
                <View key={c.key} style={[s.th, { width: c.w }, c.key === "no" ? s.first : {}]}>
                  <Text>{c.key === "code" ? t.assetCode : c.key === "loc" ? t.section : c.label}</Text>
                </View>
              ))}
            </View>
            {rows.map((r) => {
              const img = r.thumbFileName ? thumbs.get(r.thumbFileName) : undefined;
              const cell = (key: ColKey, child: React.ReactNode) => {
                const c = COL[key];
                return (
                  <View style={[s.td, { width: c.w }, key === "no" ? s.first : {}]}>
                    {typeof child === "string" || typeof child === "number" ? (
                      <Text style={{ textAlign: c.align }}>{child}</Text>
                    ) : (
                      child
                    )}
                  </View>
                );
              };
              return (
                <View key={r.id} style={s.row} wrap={false}>
                  {cell("no", r.no)}
                  {cell(
                    "img",
                    img ? (
                      // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt
                      <Image src={{ data: img, format: "jpg" }} style={s.thumb} />
                    ) : (
                      <View style={s.noImg}>
                        <Text style={{ fontSize: 9, color: "#8a94a6", textAlign: "center" }}>ไม่มีรูป</Text>
                      </View>
                    ),
                  )}
                  {cell("code", r.assetCode)}
                  {cell("name", r.assetName)}
                  {cell("bm", r.brandModel || "-")}
                  {cell("date", r.acquisitionDate ? thaiDate(r.acquisitionDate) : "-")}
                  {cell("price", money(r.price))}
                  {cell("loc", r.locationName)}
                  {cell("status", r.status)}
                </View>
              );
            })}
            {data.rows.length === 0 && (
              <View style={s.row}>
                <View style={[s.td, s.first, { width: 539 }]}>
                  <Text style={s.center}>— ไม่พบรายการตามเงื่อนไข —</Text>
                </View>
              </View>
            )}
          </View>

          {p === pages.length - 1 && (
            <View wrap={false}>
              <View style={s.summary}>
                <Text>
                  รวมทั้งสิ้น <Text style={{ fontWeight: "bold" }}>{data.total.toLocaleString("th-TH")}</Text> รายการ · มูลค่ารวม{" "}
                  <Text style={{ fontWeight: "bold" }}>{money(data.totalValue)}</Text> บาท
                </Text>
              </View>
              <Text style={{ textAlign: "right", fontSize: 13 }}>({thaiBahtText(data.totalValue)})</Text>
              {data.truncated && (
                <Text style={{ color: "#b00", fontSize: 12 }}>
                  * แสดง {data.rows.length.toLocaleString("th-TH")} รายการแรก — กรุณากรองเงื่อนไขให้แคบลงเพื่อพิมพ์ครบ
                </Text>
              )}
              <View style={s.sigs}>
                {reportSignatures(st).map(([role, name, position]) => (
                  <Sig key={role} role={role} name={name} position={position} />
                ))}
              </View>
            </View>
          )}

          <View style={s.footer} fixed>
            <Text>{st.footerNote || st.systemName}</Text>
            <Text render={({ pageNumber, totalPages }) => `หน้า ${pageNumber} / ${totalPages}`} />
          </View>
        </Page>
      ))}
    </Document>
  );
}
