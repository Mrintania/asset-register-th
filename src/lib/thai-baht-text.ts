// Number → Thai baht text, e.g. 1250.50 → "หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์".
const DIGIT = ["ศูนย์", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
const UNIT = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];

function readGroup(n: number, hasHigher = false): string {
  // n < 1,000,000; hasHigher → a trailing 1 reads "เอ็ด" (1,000,001 = หนึ่งล้านเอ็ด)
  let out = "";
  const s = String(n);
  const len = s.length;
  for (let i = 0; i < len; i++) {
    const d = Number(s[i]);
    const pos = len - i - 1;
    if (d === 0) continue;
    if (pos === 1 && d === 1) out += "สิบ";
    else if (pos === 1 && d === 2) out += "ยี่สิบ";
    else if (pos === 0 && d === 1 && (len > 1 || hasHigher)) out += "เอ็ด";
    else out += DIGIT[d] + UNIT[pos];
  }
  return out;
}

function readInteger(n: number): string {
  if (n === 0) return "ศูนย์";
  const parts: string[] = [];
  let rest = n;
  while (rest > 0) {
    const higher = Math.floor(rest / 1_000_000);
    parts.unshift(readGroup(rest % 1_000_000, higher > 0));
    rest = higher;
  }
  return parts.map((p, i) => (i < parts.length - 1 ? (p || "") + "ล้าน" : p)).join("");
}

export function thaiBahtText(amount: number): string {
  const satangTotal = Math.round(Math.abs(amount) * 100);
  const baht = Math.floor(satangTotal / 100);
  const satang = satangTotal % 100;
  const prefix = amount < 0 ? "ลบ" : "";
  if (satang === 0) return `${prefix}${readInteger(baht)}บาทถ้วน`;
  const bahtPart = baht > 0 ? `${readInteger(baht)}บาท` : "";
  return `${prefix}${bahtPart}${readInteger(satang)}สตางค์`;
}
