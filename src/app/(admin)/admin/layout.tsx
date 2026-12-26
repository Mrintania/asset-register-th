import { requireUser } from "@/lib/guard";
import { AdminShell } from "@/components/admin/AdminShell";
import { logoutAction } from "@/app/login/actions";
import { APP_VERSION } from "@/lib/version";
import { logoUrl } from "@/lib/storage-url";
import { TermsProvider } from "@/components/ui/TermsProvider";
import { termsOf } from "@/lib/terms";
import { flag, getSettings, shortName } from "@/lib/settings";
import { SiteCredit } from "@/components/public/SiteCredit";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [user, s] = await Promise.all([requireUser("asset:read"), getSettings()]);
  return (
    <TermsProvider value={termsOf(s)}>
      <AdminShell
        role={user.role}
        displayName={user.displayName}
        sectionName={user.sectionName}
        brandInfo={{ logo: logoUrl(s.logoFile), systemName: s.systemName, orgName: shortName(s) }}
        portal={flag(s.publicPortal)}
        logout={logoutAction}
      >
        <main className="flex-grow-1 min-w-0">
          <div className="container-fluid admin-content px-3 px-md-4 py-4">{children}</div>
        </main>
        <footer className="admin-footer text-center py-3 no-print">
          <SiteCredit orgName={s.organizationName} />
          <div className="small text-secondary mt-1">เวอร์ชัน {APP_VERSION}</div>
        </footer>
      </AdminShell>
    </TermsProvider>
  );
}
