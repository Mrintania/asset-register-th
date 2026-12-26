import Link from "next/link";
import { OrgLogo } from "@/components/ui/OrgLogo";
import { PublicNavLinks } from "@/components/public/PublicNavLinks";

export function PublicNav({ logo, systemName, orgName, signedIn, portal }: { logo: string; systemName: string; orgName: string; signedIn: boolean; portal: boolean }) {
  return (
    <nav className="navbar navbar-expand public-nav sticky-top" aria-label="เมนูหลัก">
      <div className="container">
        <Link href="/" className="navbar-brand d-flex align-items-center gap-2 min-w-0 me-2">
          <OrgLogo src={logo} size={40} className="flex-shrink-0" />
          <span className="lh-sm min-w-0" style={{ fontFamily: "var(--font-heading)" }}>
            <span className="d-block fs-6 text-truncate">{systemName}</span>
            <small className="d-none d-sm-block text-secondary text-truncate" style={{ fontSize: ".75rem" }}>
              {orgName}
            </small>
          </span>
        </Link>
        <div className="navbar-nav ms-auto align-items-center gap-1">
          <PublicNavLinks portal={portal} />
          {signedIn ? (
            <Link href="/admin" className="btn btn-primary btn-sm ms-1 ms-sm-2 px-3 text-nowrap rounded-pill">
              <i className="bi bi-speedometer2 me-1" />
              <span className="d-none d-sm-inline">ระบบจัดการ</span>
            </Link>
          ) : (
            <Link href="/login" className="btn btn-primary btn-sm ms-1 ms-sm-2 px-3 text-nowrap rounded-pill">
              <i className="bi bi-box-arrow-in-right me-1" />
              เข้าสู่ระบบ
            </Link>
          )}
        </div>
      </div>
    </nav>
  );
}
