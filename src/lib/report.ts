import "server-only";
import { prisma } from "@/lib/db";
import { assetWhere, type AssetFilters } from "@/lib/asset-query";
import { getSettings, type Settings } from "@/lib/settings";
import { termsOf } from "@/lib/terms";
import { STATUS_LABEL } from "@/lib/labels";
import { currentFiscalYearBE } from "@/lib/thai-date";
import { logAudit, type Actor } from "@/lib/audit";
import { sectionScope, type ScopeUser } from "@/lib/scope";

export const REPORT_MAX_ROWS = 5000;

export interface ReportRow {
  no: number;
  id: string;
  assetCode: string;
  requisitionNo: string;
  assetName: string;
  categoryName: string;
  brandModel: string;
  serialNumber: string;
  acquisitionDate: Date | null;
  fiscalYear: number | null;
  price: number;
  fundingSource: string;
  requisitionUnit: string;
  locationName: string;
  responsiblePerson: string;
  status: string;
  condition: string;
  thumbFileName: string | null;
  imageFileName: string | null;
  verificationCode: string;
}

export interface ReportData {
  rows: ReportRow[];
  total: number;
  truncated: boolean;
  totalValue: number;
  filterText: string;
  settings: Settings;
  fiscalYear: number;
  printedAt: Date;
}

export async function loadReport(f: AssetFilters, user: ScopeUser): Promise<ReportData> {
  const where = assetWhere(f, { user });
  const [settings, total, assets, sum, cat, loc] = await Promise.all([
    getSettings(),
    prisma.asset.count({ where }),
    prisma.asset.findMany({
      where,
      orderBy: [{ category: { categoryName: "asc" } }, { assetCode: "asc" }],
      take: REPORT_MAX_ROWS,
      // Only the printed columns: up to 5,000 rows are held in memory at once.
      select: {
        id: true,
        assetCode: true,
        requisitionNo: true,
        assetName: true,
        brand: true,
        model: true,
        serialNumber: true,
        acquisitionDate: true,
        fiscalYear: true,
        price: true,
        fundingSource: true,
        requisitionUnit: true,
        responsiblePerson: true,
        status: true,
        condition: true,
        thumbFileName: true,
        imageFileName: true,
        verificationCode: true,
        category: { select: { categoryName: true } },
        location: { select: { locationName: true } },
      },
    }),
    prisma.asset.aggregate({ where, _sum: { price: true } }),
    f.category ? prisma.assetCategory.findUnique({ where: { id: f.category }, select: { categoryName: true } }) : null,
    f.location
      ? prisma.assetLocation.findFirst({ where: { AND: [{ id: f.location }, sectionScope(user)] }, select: { locationName: true } })
      : null,
  ]);

  const parts = [
    f.q && `คำค้น “${f.q}”`,
    f.status && `สถานะ: ${STATUS_LABEL[f.status]}`,
    cat && `หมวด: ${cat.categoryName}`,
    loc && `${termsOf(settings).section}: ${loc.locationName}`,
  ].filter(Boolean);

  return {
    rows: assets.map((a, i) => ({
      no: i + 1,
      id: a.id,
      assetCode: a.assetCode,
      requisitionNo: a.requisitionNo ?? "",
      assetName: a.assetName,
      categoryName: a.category.categoryName,
      brandModel: [a.brand, a.model].filter(Boolean).join(" / "),
      serialNumber: a.serialNumber ?? "",
      acquisitionDate: a.acquisitionDate,
      fiscalYear: a.fiscalYear,
      price: Number(a.price),
      fundingSource: a.fundingSource ?? "",
      requisitionUnit: a.requisitionUnit ?? "",
      locationName: a.location.locationName,
      responsiblePerson: a.responsiblePerson ?? "",
      status: STATUS_LABEL[a.status],
      condition: a.condition,
      thumbFileName: a.thumbFileName,
      imageFileName: a.imageFileName,
      verificationCode: a.verificationCode,
    })),
    total,
    truncated: total > REPORT_MAX_ROWS,
    totalValue: Number(sum._sum.price ?? 0),
    filterText: parts.length ? parts.join(" · ") : "ทั้งหมด",
    settings,
    fiscalYear: Number(settings.fiscalYear) || currentFiscalYearBE(),
    printedAt: new Date(),
  };
}

/** The three signature blocks (role, name, position) at the foot of every report. */
export function reportSignatures(st: Settings): [role: string, name: string, position: string][] {
  return [
    ["ผู้จัดทำ", st.preparedBy, st.preparedByPosition],
    ["ผู้ตรวจสอบ", st.inspectedBy, st.inspectedByPosition],
    ["ผู้อนุมัติ", st.approvedBy, st.approvedByPosition],
  ];
}

export function logReport(actor: Actor, format: "CSV" | "PDF" | "PRINT", r: ReportData) {
  return logAudit({
    action: "ออกรายงาน",
    entityType: "REPORT",
    detail: { format, rows: r.rows.length, filter: r.filterText },
    actor,
  });
}
