import Link from "next/link";
import { OrgLogo } from "@/components/ui/OrgLogo";
import { logoUrl } from "@/lib/storage-url";
import { getSettings } from "@/lib/settings";
import { APP_VERSION } from "@/lib/version";
import { SiteCredit } from "@/components/public/SiteCredit";

/** Centered card used by /login, /login/mfa, /forgot-password, /reset-password. */
export async function AuthCard({
  title,
  subtitle,
  children,
  back = { href: "/", label: "กลับหน้าหลัก" },
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  back?: { href: string; label: string };
}) {
  const s = await getSettings();
  return (
    <main className="min-vh-100 d-flex align-items-center hero-gradient py-5">
      <div className="container" style={{ maxWidth: 440 }}>
        <div className="card border-0 shadow">
          <div className="card-body p-4 p-md-5">
            <div className="text-center mb-4">
              <OrgLogo src={logoUrl(s.logoFile)} size={96} className="mb-2" />
              <div className="small text-secondary mb-2">{s.organizationName}</div>
              <h1 className="h4 mb-1">{title}</h1>
              {subtitle && <p className="text-secondary small mb-0">{subtitle}</p>}
            </div>
            {children}
            <div className="text-center mt-4">
              <Link href={back.href} className="small text-decoration-none">
                <i className="bi bi-arrow-left me-1" />
                {back.label}
              </Link>
            </div>
          </div>
        </div>
        <SiteCredit orgName={s.organizationName} light className="text-center mt-3" />
        <div className="text-center small text-white-50 mt-1">เวอร์ชัน {APP_VERSION}</div>
      </div>
    </main>
  );
}
