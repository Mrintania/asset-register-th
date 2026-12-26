import { withUser } from "@/lib/route";
import { parseFilters } from "@/lib/asset-query";
import { loadReport, logReport } from "@/lib/report";
import { toCsv } from "@/lib/csv";
import { showsRequisitionNo, termsOf } from "@/lib/terms";
import { CONDITION_LABEL } from "@/lib/labels";
import { isoDate } from "@/lib/thai-date";

export const GET = withUser<unknown>(
  "asset:read",
  { limit: { key: "report:csv", max: 20, windowMs: 60_000 } },
  async (req, user) => {
    const url = req.nextUrl;
    const r = await loadReport(parseFilters(Object.fromEntries(url.searchParams)), user);
    const base = (process.env.BASE_URL || url.origin).replace(/\/+$/, "");

    const t = termsOf(r.settings);
    const withReqNo = showsRequisitionNo(t);
    const csv = toCsv(
      [
        "ลำดับ", t.assetCode, ...(withReqNo ? ["เลขที่ใบเบิก"] : []), "ชื่อครุภัณฑ์", "หมวดหมู่", "ยี่ห้อ/รุ่น", "หมายเลขเครื่อง",
        "วันที่ได้มา", "ปีงบประมาณ", "ราคา (บาท)", "แหล่งเงิน", "หน่วยที่เบิก", `${t.section}ที่เบิก`, "ผู้รับผิดชอบ",
        "สถานะ", "สภาพ", "รหัสตรวจสอบ", "URL รูปภาพ",
      ],
      r.rows.map((x) => [
        x.no, x.assetCode, ...(withReqNo ? [x.requisitionNo] : []), x.assetName, x.categoryName, x.brandModel, x.serialNumber,
        isoDate(x.acquisitionDate), x.fiscalYear ?? "", x.price.toFixed(2), x.fundingSource, x.requisitionUnit, x.locationName,
        x.responsiblePerson, x.status, CONDITION_LABEL[x.condition as keyof typeof CONDITION_LABEL],
        x.verificationCode, x.imageFileName ? `${base}/api/files/${x.imageFileName}` : "",
      ]),
    );
    await logReport(user, "CSV", r);
    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="asset-report-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
