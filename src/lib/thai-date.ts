// Display helpers — dates are stored as ISO/UTC, shown in Thai Buddhist Era.
const TZ = "Asia/Bangkok";

const dateFmt = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
  timeZone: TZ,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const dateLongFmt = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
  timeZone: TZ,
  day: "numeric",
  month: "long",
  year: "numeric",
});
const dateTimeFmt = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
  timeZone: TZ,
  day: "numeric",
  month: "short",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

type D = Date | string | null | undefined;
const toDate = (d: D) => (d ? new Date(d) : null);

export const thaiDate = (d: D) => (toDate(d) ? dateFmt.format(toDate(d)!) : "-");
export const thaiDateLong = (d: D) => (toDate(d) ? dateLongFmt.format(toDate(d)!) : "-");
export const thaiDateTime = (d: D) => (toDate(d) ? dateTimeFmt.format(toDate(d)!) : "-");

/** yyyy-mm-dd for <input type="date"> (from a @db.Date column). */
export function isoDate(d: D): string {
  const x = toDate(d);
  return x ? x.toISOString().slice(0, 10) : "";
}

/** Thai fiscal year (Oct–Sep), Buddhist Era. */
export function currentFiscalYearBE(now = new Date()): number {
  const bkk = new Date(now.toLocaleString("en-US", { timeZone: TZ }));
  const ce = bkk.getMonth() >= 9 ? bkk.getFullYear() + 1 : bkk.getFullYear();
  return ce + 543;
}

const moneyFmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: number | string | { toString(): string } | null | undefined) =>
  moneyFmt.format(Number(n ?? 0));

/** "1.5 MB" */
export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}
