import Link from "next/link";
import { OrgLogo } from "@/components/ui/OrgLogo";
import { APP_VERSION } from "@/lib/version";
import { SiteCredit } from "@/components/public/SiteCredit";

const QUICK_LINKS = [
  { href: "/assets", label: "ค้นหาครุภัณฑ์" },
  { href: "/verify", label: "ตรวจสอบป้าย QR" },
  { href: "/login", label: "เข้าสู่ระบบเจ้าหน้าที่" },
] as const;

export function PublicFooter({ logo, systemName, orgName, footerNote, portal }: { logo: string; systemName: string; orgName: string; footerNote?: string; portal: boolean }) {
  return (
    <footer className="public-footer mt-5">
      <div className="container py-5">
        <div className="row g-4">
          <div className="col-lg-6">
            <div className="d-flex align-items-center gap-3 mb-3">
              <OrgLogo src={logo} size={48} />
              <div className="lh-sm">
                <div className="fw-medium text-white" style={{ fontFamily: "var(--font-heading)" }}>
                  {systemName}
                </div>
                <div className="small">{orgName}</div>
              </div>
            </div>
            <p className="small mb-0" style={{ maxWidth: 460 }}>
              {footerNote ||
                `ระบบบันทึก ตรวจสอบ ติดตาม และบริหารจัดการครุภัณฑ์${portal ? " — ประชาชนและผู้ใช้งานทั่วไปตรวจสอบข้อมูลได้โดยไม่ต้องเข้าสู่ระบบ" : ""}`}
            </p>
          </div>
          <div className="col-sm-6 col-lg-3">
            <h2 className="public-footer-heading">ลิงก์ด่วน</h2>
            <ul className="list-unstyled small d-grid gap-2 mb-0">
              {QUICK_LINKS.filter((l) => portal || l.href === "/login").map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="public-footer-link">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="col-sm-6 col-lg-3">
            <h2 className="public-footer-heading">ระบบ</h2>
            <span className="badge rounded-pill public-footer-version">
              <i className="bi bi-git me-1" />
              เวอร์ชัน {APP_VERSION}
            </span>
          </div>
        </div>
      </div>
      <div className="public-footer-bottom py-3">
        <div className="container text-center">
          <SiteCredit orgName={orgName} light />
        </div>
      </div>
    </footer>
  );
}
