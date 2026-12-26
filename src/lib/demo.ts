import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { newVerificationCode } from "@/lib/verification";
import { NO_PASSWORD } from "@/lib/password";

// ─── Demo data (SRS §5.6) ───────────────────────────────────────────────────
// Every demo record has isDemo=true and a DEMO- code. Clearing deletes ONLY
// rows WHERE isDemo = true — every deleteMany below carries that filter, and
// tests/integration/demo.test.ts proves real rows survive.
//
// Demo section officers are created DISABLED with no password at all (not a
// well-known one): nobody can sign in as them until an admin sets a password
// and enables the account on the Users page. No credential lives in this code.

type Db = Pick<
  PrismaClient,
  "$transaction" | "asset" | "assetCategory" | "assetLocation" | "assetMovement" | "assetMaintenance" | "auditLog" | "user"
>;

/** Demo data can't be created or cleared without touching real rows. */
export class DemoConflictError extends Error {}

const CATS = [
  ["DEMO-C01", "คอมพิวเตอร์ (Demo)", "🖥️", "#1d3f72"],
  ["DEMO-C02", "โน้ตบุ๊ก (Demo)", "💻", "#2c7fb8"],
  ["DEMO-C03", "เครื่องพิมพ์ (Demo)", "🖨️", "#5b6b82"],
  ["DEMO-C04", "เฟอร์นิเจอร์ (Demo)", "🪑", "#a0662b"],
  ["DEMO-C05", "เครื่องปรับอากาศ (Demo)", "❄️", "#1aa3b8"],
  ["DEMO-C06", "โปรเจกเตอร์ (Demo)", "📽️", "#7a4fb5"],
] as const;

// Sections (แผนก) of the Signal School (รร.ส.สส.). Names are illustrative of
// the unit's structure; buildings/rooms and keepers are sample values.
// [code, name, building, room, keeper (asset responsiblePerson)]
const SECTIONS = [
  ["DEMO-S01", "กองบังคับการ รร.ส.สส. (Demo)", "อาคารกองบังคับการ", "101", "จ.ส.อ.ตัวอย่าง ธุรการ"],
  ["DEMO-S02", "กองการศึกษา (Demo)", "อาคารกองการศึกษา", "201", "ร.ท.ตัวอย่าง วางแผน"],
  ["DEMO-S03", "แผนกวิชาทหาร (Demo)", "อาคารเรียน 1", "105", "ร.ต.ตัวอย่าง ครูทหาร"],
  ["DEMO-S04", "แผนกวิชาการติดต่อสื่อสาร (Demo)", "อาคารเรียน 1", "210", "จ.ส.อ.ตัวอย่าง ครูวิทยุ"],
  ["DEMO-S05", "แผนกวิชาช่างอิเล็กทรอนิกส์ (Demo)", "อาคารเรียน 2", "104", "จ.ส.อ.ตัวอย่าง ครูช่าง"],
  ["DEMO-S06", "แผนกวิชาช่างทางสายและไฟฟ้า (Demo)", "อาคารเรียน 2", "201", "จ.ส.ท.ตัวอย่าง ครูไฟฟ้า"],
  ["DEMO-S07", "แผนกวิชาคอมพิวเตอร์และสื่อสารข้อมูล (Demo)", "อาคารเรียน 3", "204", "ร.ท.ตัวอย่าง ครูคอมพิวเตอร์"],
  ["DEMO-S08", "กองพันนักเรียน (Demo)", "อาคารกองพันนักเรียน", null, "ส.อ.ตัวอย่าง ปกครอง"],
] as const;

// Section officers: [username, rank, displayName, sectionIdx]
const OFFICERS = [
  ["demo.s02", "ร.ท.", "ตัวอย่าง วางแผน (Demo)", 1],
  ["demo.s04", "จ.ส.อ.", "ตัวอย่าง ครูวิทยุ (Demo)", 3],
  ["demo.s07", "ร.ท.", "ตัวอย่าง ครูคอมพิวเตอร์ (Demo)", 6],
] as const;

// [catIdx, sectionIdx, name, brand, model, price, status, condition, yearsAgo]
const ASSETS = [
  [0, 6, "เครื่องคอมพิวเตอร์ตั้งโต๊ะ", "Dell", "OptiPlex 7010", 24500, "ACTIVE", "GOOD", 2],
  [0, 6, "เครื่องคอมพิวเตอร์ตั้งโต๊ะ", "Dell", "OptiPlex 7010", 24500, "ACTIVE", "GOOD", 2],
  [0, 1, "เครื่องคอมพิวเตอร์ตั้งโต๊ะ", "Lenovo", "ThinkCentre M70s", 22900, "IN_REPAIR", "FAIR", 4],
  [1, 3, "เครื่องคอมพิวเตอร์โน้ตบุ๊ก", "Lenovo", "ThinkPad E14", 28900, "BORROWED", "GOOD", 1],
  [1, 3, "เครื่องคอมพิวเตอร์โน้ตบุ๊ก", "HP", "ProBook 440 G10", 27500, "ACTIVE", "EXCELLENT", 0],
  [1, 0, "เครื่องคอมพิวเตอร์โน้ตบุ๊ก", "Acer", "TravelMate P2", 19900, "BORROWED", "GOOD", 3],
  [2, 0, "เครื่องพิมพ์เลเซอร์ ขาวดำ", "Brother", "HL-L5100DN", 8900, "ACTIVE", "GOOD", 3],
  [2, 7, "เครื่องพิมพ์มัลติฟังก์ชัน สี", "Epson", "L6270", 9800, "DAMAGED", "POOR", 6],
  [3, 1, "โต๊ะประชุม 10 ที่นั่ง", "Modernform", "MF-1020", 18500, "ACTIVE", "GOOD", 5],
  [3, 0, "ตู้เอกสารเหล็ก 4 ลิ้นชัก", "Lucky World", "FC-4", 5200, "ACTIVE", "FAIR", 8],
  [3, 2, "เก้าอี้สำนักงาน", "Ergotrend", "Vertebra-03", 6900, "ACTIVE", "GOOD", 1],
  [4, 4, "เครื่องปรับอากาศ 24,000 BTU", "Daikin", "FTKF24", 32000, "IN_REPAIR", "FAIR", 7],
  [4, 6, "เครื่องปรับอากาศ 30,000 BTU", "Mitsubishi", "MSY-GN30", 38500, "ACTIVE", "GOOD", 2],
  [5, 5, "เครื่องฉายภาพโปรเจกเตอร์", "Epson", "EB-X51", 15900, "ACTIVE", "GOOD", 2],
  [5, 2, "เครื่องฉายภาพโปรเจกเตอร์", "BenQ", "MX560", 13500, "DISPOSED", "POOR", 10],
] as const;

const BY = "ระบบ (ข้อมูลสาธิต)";

export async function demoExists(db: Db) {
  return (await db.asset.count({ where: { isDemo: true } })) > 0;
}

export async function createDemo(db: Db): Promise<{ assets: number; sections: number; users: number }> {
  const now = new Date();
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
  const dateOnly = (d: Date) => new Date(d.toISOString().slice(0, 10));
  const fyBE = (d: Date) => (d.getMonth() >= 9 ? d.getFullYear() + 1 : d.getFullYear()) + 543;

  return db.$transaction(
    async (tx) => {
      const cats = [];
      for (const [code, categoryName, icon, color] of CATS)
        cats.push(await tx.assetCategory.create({ data: { code, categoryName, icon, color, isDemo: true } }));
      const locs = [];
      for (const [code, locationName, building, room] of SECTIONS)
        locs.push(await tx.assetLocation.create({ data: { code, locationName, building, room, isDemo: true } }));

      const taken = await tx.user.findMany({
        where: { username: { in: OFFICERS.map(([u]) => u) } },
        select: { username: true },
      });
      if (taken.length)
        throw new DemoConflictError(`มีชื่อผู้ใช้ ${taken.map((t) => t.username).join(", ")} อยู่แล้ว — สร้างข้อมูล Demo ไม่ได้`);
      for (const [username, rank, displayName, si] of OFFICERS)
        await tx.user.create({
          data: {
            username,
            rank,
            displayName,
            position: "เจ้าหน้าที่แผนก (ตัวอย่าง)",
            role: "SECTION",
            sectionId: locs[si].id,
            isActive: false,
            passwordHash: NO_PASSWORD,
            isDemo: true,
          },
        });

      const assets = [];
      for (const [i, [ci, li, name, brand, model, price, status, condition, yearsAgo]] of ASSETS.entries()) {
        const acq = daysAgo(yearsAgo * 365 + 30 + i * 7);
        assets.push(
          await tx.asset.create({
            data: {
              assetCode: `DEMO-${String(i + 1).padStart(4, "0")}/${fyBE(acq)}`,
              assetName: name,
              categoryId: cats[ci].id,
              locationId: locs[li].id,
              brand,
              model,
              serialNumber: `DEMO-SN${(100000 + i * 7919).toString(36).toUpperCase()}`,
              acquisitionDate: dateOnly(acq),
              fiscalYear: fyBE(acq),
              price,
              fundingSource: i % 3 === 0 ? "งบประมาณแผ่นดิน" : "เงินบำรุงการศึกษา",
              responsiblePerson: SECTIONS[li][4],
              status,
              condition,
              verificationCode: newVerificationCode(),
              note: "ข้อมูลสาธิต — ลบได้จากหน้าตั้งค่าระบบ",
              isDemo: true,
            },
          }),
        );
      }

      // History: a transfer, two open loans (one overdue), a completed loan,
      // repairs (open + done + unrepairable), a disposal.
      const mv = (data: Omit<Prisma.AssetMovementUncheckedCreateInput, "by">) =>
        tx.assetMovement.create({ data: { by: BY, isDemo: true, ...data } });
      await mv({ assetId: assets[1].id, action: "TRANSFER", fromLocationId: locs[1].id, toLocationId: locs[6].id, dateTime: daysAgo(120), note: "ย้ายเข้าห้องปฏิบัติการคอมพิวเตอร์" });
      await mv({ assetId: assets[3].id, action: "BORROW", fromLocationId: locs[3].id, borrowerName: "ร.ต.ตัวอย่าง ใจดี (แผนกวิชาการติดต่อสื่อสาร)", dueDate: dateOnly(daysAgo(-10)), dateTime: daysAgo(5), note: "ใช้สอนนอกสถานที่" });
      await mv({ assetId: assets[5].id, action: "BORROW", fromLocationId: locs[0].id, borrowerName: "จ.ส.อ.ตัวอย่าง ขยัน", dueDate: dateOnly(daysAgo(3)), dateTime: daysAgo(20), note: "ยืมไปทำรายงาน" });
      await mv({ assetId: assets[4].id, action: "BORROW", fromLocationId: locs[3].id, borrowerName: "ส.อ.ตัวอย่าง รักงาน", dueDate: dateOnly(daysAgo(40)), dateTime: daysAgo(50), returnedAt: daysAgo(41) });
      await mv({ assetId: assets[4].id, action: "RETURN", fromLocationId: locs[3].id, dateTime: daysAgo(41), note: "คืนสภาพปกติ" });
      await mv({ assetId: assets[14].id, action: "DISPOSE", fromLocationId: locs[2].id, dateTime: daysAgo(60), note: "จำหน่ายตามหนังสืออนุมัติ (ตัวอย่าง)" });

      const mt = (data: Omit<Prisma.AssetMaintenanceUncheckedCreateInput, "by">) =>
        tx.assetMaintenance.create({ data: { by: BY, isDemo: true, ...data } });
      await mt({ assetId: assets[2].id, type: "CORRECTIVE", detail: "เปิดไม่ติด พาวเวอร์ซัพพลายเสีย", cost: 1800, vendor: "ร้านคอมตัวอย่าง", startDate: dateOnly(daysAgo(4)), status: "IN_PROGRESS" });
      await mt({ assetId: assets[11].id, type: "CORRECTIVE", detail: "น้ำหยด ไม่เย็น", cost: 0, vendor: "บริษัทแอร์ตัวอย่าง", startDate: dateOnly(daysAgo(1)), status: "PENDING" });
      await mt({ assetId: assets[12].id, type: "PREVENTIVE", detail: "ล้างทำความสะอาดประจำปี", cost: 900, vendor: "บริษัทแอร์ตัวอย่าง", startDate: dateOnly(daysAgo(90)), endDate: dateOnly(daysAgo(90)), status: "COMPLETED" });
      await mt({ assetId: assets[7].id, type: "CORRECTIVE", detail: "หัวพิมพ์ตัน ชุดลูกกลิ้งเสื่อม", cost: 0, vendor: "ศูนย์บริการตัวอย่าง", startDate: dateOnly(daysAgo(30)), endDate: dateOnly(daysAgo(25)), status: "UNREPAIRABLE", note: "ค่าซ่อมสูงกว่าราคาเครื่องใหม่" });

      return { assets: assets.length, sections: locs.length, users: OFFICERS.length };
    },
    { timeout: 30_000 },
  );
}

/**
 * Delete demo rows only. Returns image files to remove (callers delete them
 * after commit). A real asset that points at a demo category/section makes
 * the FK (Restrict) fail and the whole transaction roll back — real data wins.
 * Same for a real user linked to a demo section: the FK there would quietly
 * unlink them (SetNull), so it is refused explicitly instead.
 */
export async function clearDemo(db: Db): Promise<{ counts: Record<string, number>; files: string[] }> {
  return db.$transaction(
    async (tx) => {
      const realMembers = await tx.user.findMany({
        where: { isDemo: false, section: { isDemo: true } },
        select: { username: true },
      });
      if (realMembers.length)
        throw new DemoConflictError(
          `ล้างไม่ได้: ผู้ใช้จริง ${realMembers.map((u) => u.username).join(", ")} ผูกกับแผนกของ Demo อยู่ — ย้ายผู้ใช้ไปแผนกจริงก่อน`,
        );
      const imgs = await tx.asset.findMany({
        where: { isDemo: true },
        select: { imageFileName: true, thumbFileName: true },
      });
      const counts = {
        movements: (await tx.assetMovement.deleteMany({ where: { isDemo: true } })).count,
        maintenance: (await tx.assetMaintenance.deleteMany({ where: { isDemo: true } })).count,
        assets: (await tx.asset.deleteMany({ where: { isDemo: true } })).count,
        categories: (await tx.assetCategory.deleteMany({ where: { isDemo: true } })).count,
        users: (await tx.user.deleteMany({ where: { isDemo: true } })).count, // sessions cascade
        locations: (await tx.assetLocation.deleteMany({ where: { isDemo: true } })).count,
        auditLogs: (await tx.auditLog.deleteMany({ where: { isDemo: true } })).count,
      };
      const files = imgs.flatMap((i) => [i.imageFileName, i.thumbFileName]).filter((f): f is string => !!f);
      return { counts, files };
    },
    { timeout: 30_000 },
  );
}
