/* eslint-disable @next/next/no-img-element -- server-resized thumbnails */
import { getTerms } from "@/lib/settings";
import { requireUser } from "@/lib/guard";
import { parseFilters } from "@/lib/asset-query";
import { loadReport, logReport, reportSignatures } from "@/lib/report";
import { fileUrl } from "@/lib/storage-url";
import { money, thaiDate, thaiDateLong } from "@/lib/thai-date";
import { thaiBahtText } from "@/lib/thai-baht-text";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "พิมพ์บัญชีรายการครุภัณฑ์" };

export default async function PrintReport({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTerms();
  const user = await requireUser("asset:read");
  const r = await loadReport(parseFilters(await searchParams), user);
  await logReport(user, "PRINT", r);
  const st = r.settings;

  return (
    <div className="bg-white p-3 p-md-4 rounded-3 shadow-sm print-sheet">
      <div className="d-flex justify-content-end gap-2 mb-3 no-print">
        <PrintButton />
      </div>
      <div className="text-center mb-3">
        <h1 className="h4 mb-1">บัญชีรายการครุภัณฑ์</h1>
        <div>{st.organizationName}</div>
        <div className="small text-secondary">
          ประจำปีงบประมาณ พ.ศ. {r.fiscalYear} · พิมพ์เมื่อ {thaiDateLong(r.printedAt)}
        </div>
        <div className="small text-secondary">เงื่อนไข: {r.filterText}</div>
      </div>
      <div className="table-responsive">
        <table className="table table-bordered table-sm print-table align-middle">
          <thead className="table-light text-center">
            <tr>
              <th style={{ width: "5%" }}>ลำดับ</th>
              <th style={{ width: "8%" }}>รูป</th>
              <th style={{ width: "14%" }}>{t.assetCode}</th>
              <th>รายการ</th>
              <th style={{ width: "13%" }}>ยี่ห้อ / รุ่น</th>
              <th style={{ width: "9%" }}>วันที่ได้มา</th>
              <th style={{ width: "10%" }}>ราคา (บาท)</th>
              <th style={{ width: "12%" }}>{t.section}</th>
              <th style={{ width: "8%" }}>สถานะ</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((x) => (
              <tr key={x.id} className="print-avoid-break">
                <td className="text-center">{x.no}</td>
                <td className="text-center">
                  {x.thumbFileName ? (
                    <img src={fileUrl(x.thumbFileName)!} alt="" width={44} height={44} style={{ objectFit: "cover" }} />
                  ) : (
                    <span className="text-secondary small">ไม่มีรูป</span>
                  )}
                </td>
                <td className="text-break">{x.assetCode}</td>
                <td>{x.assetName}</td>
                <td>{x.brandModel || "-"}</td>
                <td className="text-center">{thaiDate(x.acquisitionDate)}</td>
                <td className="text-end">{money(x.price)}</td>
                <td>{x.locationName}</td>
                <td className="text-center">{x.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-end print-avoid-break">
        รวมทั้งสิ้น <strong>{r.total.toLocaleString("th-TH")}</strong> รายการ · มูลค่ารวม <strong>{money(r.totalValue)}</strong> บาท
        <div className="small">({thaiBahtText(r.totalValue)})</div>
        {r.truncated && <div className="text-danger small">* แสดง {r.rows.length} รายการแรก</div>}
      </div>
      <div className="row text-center mt-5 print-avoid-break">
        {reportSignatures(st).map(([role, name, pos]) => (
          <div className="col-12 col-sm-4 mb-4 mb-sm-0" key={role}>
            <div>ลงชื่อ ....................................</div>
            <div className="mt-1">( {name || "...................................."} )</div>
            <div>{pos || "ตำแหน่ง ...................................."}</div>
            <div className="fw-medium">{role}</div>
            <div className="small">วันที่ ...... / ...... / ......</div>
          </div>
        ))}
      </div>
    </div>
  );
}
