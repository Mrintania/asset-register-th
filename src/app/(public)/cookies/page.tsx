import { flag, getSettings } from "@/lib/settings";
import { ContactInfo, LegalPage } from "@/components/legal/LegalPage";
import { COOKIE_NOTICE_KEY } from "@/components/public/cookie-notice-key";

export const metadata = { title: "นโยบายคุกกี้" };

// Keep this table in sync with what the app really sets: Auth.js cookies
// (src/lib/auth.ts), the sign-in challenge (src/lib/login.ts), the Google
// OAuth state (src/lib/google.ts) and Cloudflare in front of the site.
const COOKIES: [name: string, purpose: string, lifetime: string, party: string][] = [
  ["__Secure-authjs.session-token", "เก็บสถานะการเข้าสู่ระบบของเจ้าหน้าที่ (เข้ารหัส)", "สูงสุด 30 วัน หรือ 8 ชั่วโมงหากไม่เลือก “จดจำการเข้าสู่ระบบ”", "ระบบ (First-party)"],
  ["__Host-authjs.csrf-token", "ป้องกันการปลอมแปลงคำขอข้ามเว็บไซต์ (CSRF)", "จนปิดเบราว์เซอร์", "ระบบ"],
  ["__Secure-authjs.callback-url", "จำหน้าที่จะกลับไปหลังเข้าสู่ระบบ", "จนปิดเบราว์เซอร์", "ระบบ"],
  ["__Host-edu-login", "เชื่อมขั้นตอนเข้าสู่ระบบกับการยืนยันตัวตนขั้นที่ 2 (MFA)", "10 นาที", "ระบบ"],
  ["edu-google-oauth", "ตรวจสอบความถูกต้องของการเข้าสู่ระบบด้วย Google (state/PKCE/nonce)", "10 นาที", "ระบบ"],
  ["__cf_bm, cf_clearance", "แยกแยะผู้ใช้จริงกับบอท และป้องกันการโจมตี (เฉพาะเมื่อหน่วยงานใช้ Cloudflare)", "30 นาที – ตามที่ Cloudflare กำหนด", "Cloudflare (ผู้ให้บริการเครือข่าย)"],
];

export default async function CookiesPage() {
  const s = await getSettings();
  return (
    <LegalPage
      current="/cookies"
      title="นโยบายคุกกี้"
      icon="bi-cookie"
      intro={
        <>
          คุกกี้คือไฟล์ข้อความขนาดเล็กที่เว็บไซต์บันทึกไว้ในเบราว์เซอร์ของท่าน ระบบบริหารจัดการครุภัณฑ์ของ{s.organizationName}
          ใช้<strong>เฉพาะคุกกี้ที่จำเป็นต่อการทำงานและความปลอดภัยของระบบ</strong> ไม่ใช้คุกกี้เพื่อการโฆษณา
          การติดตามข้ามเว็บไซต์ หรือการวิเคราะห์ที่ระบุตัวบุคคล
        </>
      }
      sections={[
        {
          id: "types",
          title: "ประเภทคุกกี้ที่ใช้",
          body: (
            <>
              <p>
                <strong>คุกกี้ที่จำเป็นอย่างยิ่ง (Strictly Necessary Cookies)</strong> — ทำให้เข้าสู่ระบบ
                รักษาความปลอดภัย และป้องกันการโจมตีได้ หากปิดการใช้งาน เจ้าหน้าที่จะเข้าสู่ระบบไม่ได้
                คุกกี้ประเภทนี้ใช้ได้โดยไม่ต้องขอความยินยอม เพราะจำเป็นต่อการให้บริการที่ท่านร้องขอ
                และเพื่อประโยชน์โดยชอบด้วยกฎหมายในการรักษาความมั่นคงปลอดภัยของระบบ (PDPA มาตรา 24(4) และ 24(5))
              </p>
              <p className="mb-0">
                ผู้เข้าชมทั่วไปที่ไม่ได้เข้าสู่ระบบจะไม่ได้รับคุกกี้ของระบบ (ยกเว้นคุกกี้ความปลอดภัยของ Cloudflare หากหน่วยงานใช้บริการนี้)
              </p>
            </>
          ),
        },
        {
          id: "list",
          title: "รายการคุกกี้",
          body: (
            <div className="table-responsive">
              <table className="table table-sm table-bordered small align-top">
                <thead className="table-light">
                  <tr>
                    <th>ชื่อคุกกี้</th>
                    <th>วัตถุประสงค์</th>
                    <th>อายุ</th>
                    <th>ผู้กำหนด</th>
                  </tr>
                </thead>
                <tbody>
                  {COOKIES.map(([name, purpose, life, party]) => (
                    <tr key={name}>
                      <td>
                        <code>{name}</code>
                      </td>
                      <td>{purpose}</td>
                      <td>{life}</td>
                      <td>{party}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="small text-secondary">
                เมื่อเปิดใช้งานผ่าน HTTP ภายในเครือข่าย ชื่อคุกกี้จะไม่มีคำนำหน้า <code>__Secure-</code>/<code>__Host-</code> ·
                คุกกี้ของระบบทั้งหมดตั้งค่า HttpOnly (สคริปต์อ่านไม่ได้) และ SameSite=Lax
              </p>
            </div>
          ),
        },
        {
          id: "storage",
          title: "ที่เก็บข้อมูลในเบราว์เซอร์ (Local Storage) และสถิติการเข้าชม",
          body: (
            <ul>
              <li>
                <code>{COOKIE_NOTICE_KEY}</code> — จำว่าท่านรับทราบประกาศการใช้คุกกี้แล้ว เพื่อไม่แสดงซ้ำ (ไม่ส่งไปยังเครื่องให้บริการ)
              </li>
              <li>
                หน่วยงานอาจใช้ Cloudflare Web Analytics เพื่อนับสถิติการเข้าชมแบบรวม ซึ่งไม่ใช้คุกกี้และไม่ติดตามผู้ใช้รายบุคคล
              </li>
            </ul>
          ),
        },
        {
          id: "manage",
          title: "การจัดการคุกกี้",
          body: (
            <p className="mb-0">
              ท่านลบหรือปิดกั้นคุกกี้ได้จากการตั้งค่าเบราว์เซอร์ (เช่น Chrome: การตั้งค่า → ความเป็นส่วนตัวและความปลอดภัย → คุกกี้)
              การปิดกั้นคุกกี้ที่จำเป็นจะทำให้เข้าสู่ระบบส่วนเจ้าหน้าที่ไม่ได้{flag(s.publicPortal) && " แต่ยังค้นหาและตรวจสอบครุภัณฑ์ในส่วนสาธารณะได้ตามปกติ"}
              หากหน่วยงานจะใช้คุกกี้ประเภทอื่นในอนาคต จะขอความยินยอมจากท่านก่อนทุกครั้ง
            </p>
          ),
        },
        { id: "contact", title: "ช่องทางติดต่อ", body: <ContactInfo s={s} /> },
      ]}
    />
  );
}
