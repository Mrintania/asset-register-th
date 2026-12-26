import { requireUser } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { money } from "@/lib/thai-date";
import { assetWhere, filterQuery, parseFilters } from "@/lib/asset-query";
import { PageHeader } from "@/components/admin/PageHeader";
import { AssetFilterBar } from "@/components/assets/AssetFilterBar";
import { loadFormOptions } from "@/lib/master-data";
import { pdfTooLargeMessage } from "@/lib/pdf/limits";

export const metadata = { title: "รายงาน" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser("asset:read");
  const f = parseFilters(await searchParams);
  const where = assetWhere(f, { user });
  const [opts, count, sum] = await Promise.all([
    loadFormOptions(user),
    prisma.asset.count({ where }),
    prisma.asset.aggregate({ where, _sum: { price: true } }),
  ]);
  const q = filterQuery(f);
  const pdfTooLarge = pdfTooLargeMessage(count);

  return (
    <>
      <PageHeader title="รายงานบัญชีครุภัณฑ์" icon="bi-file-earmark-text" subtitle="เลือกเงื่อนไข แล้วเลือกรูปแบบรายงาน" />
      <AssetFilterBar basePath="/admin/reports" filters={f} categories={opts.categories} locations={opts.locations} />
      <div className="card">
        <div className="card-body">
          <div className="mb-3">
            ตามเงื่อนไขนี้: <strong>{count.toLocaleString("th-TH")}</strong> รายการ · มูลค่ารวม{" "}
            <strong>{money(sum._sum.price)}</strong> บาท
          </div>
          <div className="row g-3">
            {[
              { href: pdfTooLarge ? undefined : `/api/reports/pdf${q}`, icon: "bi-file-earmark-pdf", color: "danger", title: "PDF (A4 แนวตั้ง)", desc: pdfTooLarge ?? "หัวรายงานแบบราชการ รูปครุภัณฑ์ สรุปมูลค่า และช่องลงนาม 3 ตำแหน่ง", target: "_blank" },
              { href: `/admin/reports/print${q}`, icon: "bi-printer", color: "primary", title: "พิมพ์จากเบราว์เซอร์", desc: "เปิดหน้าพร้อมพิมพ์ A4 แล้วกด Ctrl/⌘ + P", target: "_blank" },
              { href: `/api/reports/csv${q}`, icon: "bi-filetype-csv", color: "success", title: "CSV (Excel)", desc: "UTF-8 BOM เปิดใน Excel ภาษาไทยไม่เพี้ยน มีลิงก์รูปภาพ", target: undefined },
            ].map((x) => {
              const body = (
                <div className="card-body">
                  <i className={`bi ${x.icon} fs-2 text-${x.href ? x.color : "secondary"}`} />
                  <div className="fw-medium mt-2">{x.title}</div>
                  <div className={`small ${x.href ? "text-secondary" : "text-danger"}`}>{x.desc}</div>
                </div>
              );
              return (
                <div className="col-md-4" key={x.title}>
                  {x.href ? (
                    <a href={x.href} target={x.target} rel="noopener" className="card h-100 text-decoration-none text-body portal-card">
                      {body}
                    </a>
                  ) : (
                    <div className="card h-100 bg-body-tertiary" aria-disabled="true">
                      {body}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="small text-secondary mt-3">
            ชื่อผู้จัดทำ/ผู้ตรวจสอบ/ผู้อนุมัติ และปีงบประมาณบนหัวรายงาน ตั้งได้ที่หน้า “ตั้งค่าระบบ”
          </div>
        </div>
      </div>
    </>
  );
}
