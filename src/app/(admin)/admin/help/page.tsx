import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { requireUser } from "@/lib/guard";
import { ASSET_IMPORT_MAX_ROWS } from "@/lib/asset-import";
import { PDF_MAX_ROWS } from "@/lib/pdf/limits";
import { can, isSectionScoped } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";
import { roleLabel, termsOf } from "@/lib/terms";
import { APP_VERSION } from "@/lib/version";
import { PrintButton } from "../reports/print/PrintButton";

export const metadata = { title: "คู่มือใช้งาน" };

type Section = { id: string; title: string; show?: boolean; body: React.ReactNode };

/** The user guide: only what the reader's role can do, in the organisation's own words. */
export default async function HelpPage() {
  const user = await requireUser("asset:read");
  const s = await getSettings();
  const t = termsOf(s);
  const write = can(user.role, "asset:write");
  const admin = can(user.role, "user:manage");
  const scoped = isSectionScoped(user.role);
  const auto = s.assetNumberMode === "auto";

  const sections: Section[] = [
    {
      id: "start",
      title: "เริ่มต้นใช้งาน",
      body: (
        <ol>
          <li>เปิดลิงก์ตั้งรหัสผ่านที่ผู้ดูแลระบบส่งให้ ลิงก์ใช้ได้ครั้งเดียว ถ้าหมดอายุให้ขอใหม่</li>
          <li>เข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่านที่ตั้ง ใส่รหัสผิด 5 ครั้งบัญชีจะถูกล็อก 15 นาที</li>
          <li>
            เปิด <Link href="/admin/account">บัญชีของฉัน</Link> แล้วตั้งค่าแอป Authenticator เพื่อให้คนที่รู้รหัสผ่านอย่างเดียวเข้าบัญชีไม่ได้
          </li>
        </ol>
      ),
    },
    {
      id: "find",
      title: "ค้นหาครุภัณฑ์",
      body: (
        <ul>
          <li>
            พิมพ์{t.assetCode} ชื่อ ยี่ห้อ หรือหมายเลขเครื่องในช่องค้นหาด้านบน หรือกรองที่หน้า <Link href="/admin/assets">ครุภัณฑ์</Link>
          </li>
          <li>สแกน QR บนป้ายด้วยกล้องโทรศัพท์ แล้วเปิดลิงก์ที่ขึ้นมา</li>
          {scoped && <li>บัญชีของคุณเห็นเฉพาะครุภัณฑ์ของ{t.section}ที่ดูแล</li>}
        </ul>
      ),
    },
    {
      id: "add",
      title: "เพิ่มครุภัณฑ์",
      show: write,
      body: (
        <>
          <p>
            <strong>ทีละรายการ</strong> กด <Link href="/admin/assets/new">เพิ่มครุภัณฑ์</Link> กรอกข้อมูลแล้วบันทึก{" "}
            {auto ? `เว้น${t.assetCode}ว่างไว้ให้ระบบออกเลขให้ หรือพิมพ์เลขเดิมเองก็ได้` : `ต้องกรอก${t.assetCode}เอง ห้ามซ้ำ`} ถ่ายรูปจากโทรศัพท์ได้ในหน้าเดียวกัน
          </p>
          <p className="mb-1">
            <strong>ทั้งทะเบียนจาก Excel</strong> ครั้งละไม่เกิน {ASSET_IMPORT_MAX_ROWS.toLocaleString("th-TH")} รายการ
          </p>
          <ol>
            <li>
              เปิด <Link href="/admin/assets/import">นำเข้าครุภัณฑ์</Link> แล้วดาวน์โหลดไฟล์ตัวอย่าง
            </li>
            <li>วางข้อมูลให้ตรงหัวคอลัมน์ ชื่อหมวดหมู่และ{t.section}ต้องมีในระบบก่อน</li>
            <li>บันทึกเป็น CSV UTF-8 แล้วเลือกไฟล์ กด “ตรวจสอบไฟล์”</li>
            <li>ถ้ามีแถวผิด แก้ใน Excel แล้วตรวจใหม่ ผิดแม้แถวเดียวระบบจะไม่นำเข้าเลย จึงไม่มีข้อมูลค้างครึ่งไฟล์</li>
            <li>ดูวันที่และราคาในตัวอย่างให้ถูกต้อง แล้วกด “นำเข้า”</li>
          </ol>
        </>
      ),
    },
    {
      id: "move",
      title: "ย้าย ยืม คืน จำหน่าย สูญหาย",
      show: write,
      body: (
        <>
          <p>
            เปิดหน้าครุภัณฑ์แล้วกด “ย้าย / ยืม / คืน” หรือเปิด <Link href="/admin/movements/new">บันทึกรายการ</Link> แล้วค้นหรือสแกนป้าย
            ระบบแสดงเฉพาะรายการที่ทำได้ตามสถานะปัจจุบัน
          </p>
          <ul>
            {scoped ? <li>การย้ายข้าม{t.section}ทำโดยเจ้าหน้าที่พัสดุ</li> : <li>ย้าย: เลือก{t.section}ปลายทาง</li>}
            <li>ยืม: ใส่ชื่อผู้ยืมและกำหนดคืน รายการที่เกินกำหนดจะเป็นแถวสีแดงและนับไว้ในแดชบอร์ด</li>
            <li>คืน: กด “รับคืน” ที่หน้าย้าย / ยืม / คืน</li>
            <li>จำหน่ายหรือสูญหาย: ใส่เลขที่หนังสืออนุมัติในหมายเหตุ ครุภัณฑ์ยังอยู่ในทะเบียนพร้อมประวัติ</li>
          </ul>
        </>
      ),
    },
    {
      id: "repair",
      title: "แจ้งซ่อม",
      show: write,
      body: (
        <p>
          กด “แจ้งซ่อม” ที่หน้าครุภัณฑ์ บันทึกอาการ ร้าน และค่าใช้จ่าย เมื่อซ่อมเสร็จให้เปิดงานเดิมที่หน้า <Link href="/admin/maintenance">ซ่อมบำรุง</Link>{" "}
          แล้วเปลี่ยนสถานะงาน
        </p>
      ),
    },
    {
      id: "labels",
      title: "พิมพ์ป้าย QR",
      body: (
        <ol>
          <li>
            เปิด <Link href="/admin/labels">ป้าย QR</Link> แล้วกรองรายการที่ต้องการ แสดงครั้งละไม่เกิน 240 ป้าย
          </li>
          <li>กด “พิมพ์” เลือกกระดาษ A4 แนวตั้ง ขนาด 100% ได้แถวละ 3 ป้าย</li>
          <li>พิมพ์ลงสติกเกอร์แผ่นเดียวก่อน แล้วลองสแกนให้แน่ใจ</li>
        </ol>
      ),
    },
    {
      id: "reports",
      title: "ออกรายงาน",
      body: (
        <ul>
          <li>
            เปิด <Link href="/admin/reports">รายงาน</Link> ตั้งเงื่อนไข แล้วเลือก PDF, พิมพ์จากเบราว์เซอร์ หรือ CSV
          </li>
          <li>PDF ออกได้ครั้งละไม่เกิน {PDF_MAX_ROWS} รายการ ถ้ามากกว่านั้นให้กรองเป็นส่วน ๆ หรือใช้ CSV</li>
          {admin && (
            <li>
              ชื่อผู้ลงนามและปีงบประมาณตั้งที่ <Link href="/admin/settings">ตั้งค่าระบบ</Link>
            </li>
          )}
        </ul>
      ),
    },
    {
      id: "golive",
      title: "ก่อนเปิดใช้จริง (ผู้ดูแลระบบ)",
      show: admin,
      body: (
        <ol>
          <li>
            ใส่ชื่อหน่วย ตรา คำเรียก และรูปแบบ{t.assetCode} ที่ <Link href="/admin/settings">ตั้งค่าระบบ</Link> แล้วเพิ่ม <Link href="/admin/sections">{t.section}</Link> และ{" "}
            <Link href="/admin/categories">หมวดหมู่</Link>
          </li>
          <li>ถ้าเคยสร้างข้อมูล Demo ให้กด “ล้างข้อมูล Demo” ในหน้าตั้งค่า ข้อมูลจริงไม่ถูกลบ</li>
          <li>
            ให้ผู้รับผิดชอบข้อมูลส่วนบุคคล (PDPA) ของหน่วยอ่าน <Link href="/privacy">นโยบายความเป็นส่วนตัว</Link>, <Link href="/cookies">นโยบายคุกกี้</Link>,{" "}
            <Link href="/terms">นโยบายเว็บไซต์</Link> และ <Link href="/disclaimer">ข้อจำกัดความรับผิดชอบ</Link> ว่าตรงกับการใช้งานจริง
          </li>
          <li>ตัดสินใจว่าจะเปิดหน้าสาธารณะหรือไม่ และปิดหมวดที่ไม่ควรเผยแพร่ในหน้าหมวดหมู่</li>
          <li>
            เปิด <Link href="/admin/status">สถานะระบบ</Link> ทุกข้อต้องเป็นสีเขียว
          </li>
          <li>ทดลองดาวน์โหลดไฟล์สำรองหนึ่งครั้ง และเก็บไฟล์ .env ของเครื่องเซิร์ฟเวอร์ไว้นอกเครื่อง</li>
        </ol>
      ),
    },
    {
      id: "users",
      title: "จัดการผู้ใช้ (ผู้ดูแลระบบ)",
      show: admin,
      body: (
        <>
          <ul>
            <li>
              เพิ่มที่หน้า <Link href="/admin/users">ผู้ใช้งาน</Link> ไม่ต้องตั้งรหัสผ่านให้ ระบบจะแสดงลิงก์ให้คัดลอกส่งถึงเจ้าของบัญชี ใช้ได้ 72 ชั่วโมงและแสดงครั้งเดียว
            </li>
            <li>ลืมรหัสผ่าน: กดปุ่มรูปโซ่ท้ายชื่อเพื่อสร้างลิงก์ใหม่ ลิงก์เดิมจะใช้ไม่ได้</li>
            <li>ย้ายหรือพ้นหน้าที่: กดแก้ไข แล้วปิด “เปิดใช้งานบัญชี” ผู้ใช้จะหลุดจากระบบทันทีและประวัติยังอยู่</li>
            <li>ควรมีผู้ดูแลระบบอย่างน้อย 2 คน</li>
          </ul>
          <table className="table table-sm">
            <thead>
              <tr>
                <th>บทบาท</th>
                <th>ทำได้</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{roleLabel("ADMIN", t)}</td>
                <td>ทุกอย่าง</td>
              </tr>
              <tr>
                <td>{roleLabel("STAFF", t)}</td>
                <td>จัดการครุภัณฑ์ทั้งหมด หมวดหมู่ และ{t.section}</td>
              </tr>
              <tr>
                <td>{roleLabel("AUDITOR", t)}</td>
                <td>ดูข้อมูลทั้งหมดและออกรายงาน แก้ไขไม่ได้</td>
              </tr>
              <tr>
                <td>{roleLabel("SECTION", t)}</td>
                <td>จัดการครุภัณฑ์เฉพาะ{t.section}ของตน</td>
              </tr>
            </tbody>
          </table>
        </>
      ),
    },
    {
      id: "backup",
      title: "สำรองและกู้คืนข้อมูล (ผู้ดูแลระบบ)",
      show: can(user.role, "backup:manage"),
      body: (
        <ul>
          <li>
            ระบบสำรองฐานข้อมูลเองทุกวันตามเวลาที่ตั้งในหน้า <Link href="/admin/backup">สำรองข้อมูล</Link> ค่าเริ่มต้น<strong>ไม่รวมรูปภาพ</strong>{" "}
            เปิดให้รวมได้ในหน้าเดียวกัน
          </li>
          <li>อย่างน้อยสัปดาห์ละครั้ง ให้สร้างไฟล์สำรองที่รวมรูปภาพ แล้วดาวน์โหลดไปเก็บที่เครื่องอื่น ในไฟล์มีข้อมูลทั้งหมด จึงต้องเก็บในที่ปลอดภัย</li>
          <li>การกู้คืนแทนที่ข้อมูลทั้งหมด ระบบสำรองข้อมูลปัจจุบันไว้ให้ก่อนเสมอ และทุกคนต้องเข้าสู่ระบบใหม่</li>
          <li>สำรองข้อมูลก่อนนำเข้าไฟล์ใหญ่ทุกครั้ง เพื่อย้อนกลับได้</li>
        </ul>
      ),
    },
    {
      id: "problems",
      title: "ปัญหาที่พบบ่อย",
      body: (
        <dl className="mb-0">
          <dt>เปิดกล้องสแกนในเว็บไม่ได้</dt>
          <dd>เบราว์เซอร์ให้ใช้กล้องเฉพาะเว็บที่เป็น https:// ใช้แอปกล้องของโทรศัพท์สแกน หรือพิมพ์รหัสตรวจสอบใต้ QR แทน</dd>
          <dt>ภาษาไทยในไฟล์ CSV เพี้ยน</dt>
          <dd>ใน Excel เลือกบันทึกเป็น “CSV UTF-8 (Comma delimited)” แล้วอัปโหลดใหม่</dd>
          <dt>ขึ้นว่าไม่มีสิทธิ์เข้าถึง</dt>
          <dd>บทบาทของคุณไม่รวมหน้านั้น ติดต่อผู้ดูแลระบบ</dd>
          {write && (
            <>
              <dt>บันทึกครุภัณฑ์ผิด</dt>
              <dd>กด “แก้ไข” ที่หน้าครุภัณฑ์ ถ้าเพิ่มซ้ำหรือไม่ควรมีในทะเบียน ให้ผู้ดูแลระบบลบ</dd>
            </>
          )}
          {admin && (
            <>
              <dt>ผู้ดูแลระบบเข้าไม่ได้ทุกคน</dt>
              <dd>
                ที่เครื่องเซิร์ฟเวอร์ รัน <code>./manage.sh reset-admin</code> จะได้ลิงก์ตั้งรหัสผ่านใหม่
              </dd>
            </>
          )}
        </dl>
      ),
    },
  ].filter((x) => x.show !== false);

  return (
    <>
      <PageHeader title="คู่มือใช้งาน" icon="bi-book" subtitle={`สำหรับ${roleLabel(user.role, t)} · ${APP_VERSION}`} actions={<PrintButton />} />
      <nav className="card card-body mb-4 no-print" aria-label="สารบัญ">
        <ol className="mb-0 row row-cols-1 row-cols-md-2">
          {sections.map((x) => (
            <li key={x.id} className="col">
              <a href={`#${x.id}`}>{x.title}</a>
            </li>
          ))}
        </ol>
      </nav>
      {sections.map((x) => (
        <section key={x.id} id={x.id} className="card mb-3 help-section" aria-labelledby={`${x.id}-title`}>
          <div className="card-body">
            <h2 id={`${x.id}-title`} className="h5">
              {x.title}
            </h2>
            {x.body}
          </div>
        </section>
      ))}
    </>
  );
}
