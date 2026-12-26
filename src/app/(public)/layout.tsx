import { getSettings } from "@/lib/settings";
import { currentUser } from "@/lib/guard";
import { PublicNav } from "@/components/public/PublicNav";
import { PublicFooter } from "@/components/public/PublicFooter";

// Every public page reads live data; never prerender at build (no DB in CI).
export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [s, user] = await Promise.all([getSettings(), currentUser()]);
  return (
    <div className="d-flex flex-column min-vh-100">
      <PublicNav orgName={s.organizationName} signedIn={!!user} />
      <div className="flex-grow-1">{children}</div>
      <PublicFooter orgName={s.organizationName} footerNote={s.footerNote} />
    </div>
  );
}
