// PDF reports are laid out on the app's only thread, in a process
// whose heap is capped at 384 MB (docker/entrypoint.sh), possibly behind a proxy
// that stops waiting after about 100 s. Under that cap, 800 rows took about 55 s and 440 MB. CSV and browser
// printing keep their own limit (REPORT_MAX_ROWS in src/lib/report.ts).
export const PDF_MAX_ROWS = 800;

/** Why a PDF of `total` rows is refused, or null when it can be made. */
export function pdfTooLargeMessage(total: number): string | null {
  if (total <= PDF_MAX_ROWS) return null;
  const n = (v: number) => v.toLocaleString("th-TH");
  return `PDF สร้างได้ครั้งละไม่เกิน ${n(PDF_MAX_ROWS)} รายการ (เงื่อนไขนี้มี ${n(total)} รายการ) กรุณากรองให้แคบลง (เช่น ตามหมวดหมู่หรือสถานะ) หรือใช้ CSV / พิมพ์จากเบราว์เซอร์`;
}
