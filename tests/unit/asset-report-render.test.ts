// The server side of the PDF report: its row limit and what it embeds.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PDF_MAX_ROWS, pdfTooLargeMessage } from "@/lib/pdf/limits";
import { PDF_THUMB_PX, renderAssetReport } from "@/lib/pdf/render";
import type { ReportData } from "@/lib/report";
import { SETTING_DEFAULTS } from "@/lib/settings";

describe("PDF row limit", () => {
  it("allows a report up to the limit", () => {
    expect(pdfTooLargeMessage(0)).toBeNull();
    expect(pdfTooLargeMessage(PDF_MAX_ROWS)).toBeNull();
  });

  it("refuses a bigger one, saying the limit, the count and what to do", () => {
    const message = pdfTooLargeMessage(1234)!;
    expect(message).toContain("ไม่เกิน 800 รายการ");
    expect(message).toContain("1,234 รายการ");
    expect(message).toContain("กรุณากรอง");
    expect(message).toContain("CSV");
  });
});

describe("renderAssetReport thumbnails", () => {
  const name = "ASSET_TEST-1_1700000000000_abcdef_thumb.jpg";
  let dir = "";

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "report-thumbs-"));
    vi.stubEnv("UPLOAD_DIR", dir);
    const stored = await sharp({ create: { width: 320, height: 320, channels: 3, background: "#36c" } }).jpeg().toBuffer();
    await writeFile(path.join(dir, name), stored);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it("embeds a thumbnail scaled down to its printed size", async () => {
    const data: ReportData = {
      rows: [
        {
          no: 1,
          id: "row-1",
          requisitionNo: "",
          assetCode: "7440-001-0001/67",
          assetName: "ตู้เก็บเอกสาร",
          categoryName: "ครุภัณฑ์สำนักงาน",
          brandModel: "",
          serialNumber: "",
          acquisitionDate: null,
          fiscalYear: null,
          price: 1,
          fundingSource: "",
          requisitionUnit: "",
          locationName: "แผนกเตรียมการ",
          responsiblePerson: "",
          status: "ใช้งานได้",
          condition: "",
          thumbFileName: name,
          imageFileName: null,
          verificationCode: "",
        },
      ],
      total: 1,
      truncated: false,
      totalValue: 1,
      filterText: "ทั้งหมด",
      settings: { ...SETTING_DEFAULTS },
      fiscalYear: 2569,
      printedAt: new Date("2026-12-01T03:00:00Z"),
    };
    const pdf = (await renderAssetReport(data)).toString("latin1");
    expect(PDF_THUMB_PX).toBe(120);
    expect(pdf).toMatch(/\/Subtype \/Image/);
    expect([...pdf.matchAll(/\/Width (\d+)\s/g)].map((m) => Number(m[1]))).toEqual([PDF_THUMB_PX]);
  }, 60_000);
});
