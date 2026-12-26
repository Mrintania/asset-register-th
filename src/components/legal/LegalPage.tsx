import Link from "next/link";
import type { Settings } from "@/lib/settings";
import { LEGAL_LINKS } from "@/components/public/SiteCredit";

/** Date every policy was last revised — bump it whenever the text changes. */
export const POLICY_DATE = "26 ธันวาคม 2569";

/** Shell for /privacy, /cookies, /terms, /disclaimer: title, TOC, sibling links. */
export function LegalPage({
  title,
  icon,
  intro,
  sections,
  current,
}: {
  title: string;
  icon: string;
  intro: React.ReactNode;
  sections: { id: string; title: string; body: React.ReactNode }[];
  current: string;
}) {
  return (
    <main className="container py-5" style={{ maxWidth: 920 }}>
      <nav aria-label="breadcrumb" className="small mb-3">
        <ol className="breadcrumb mb-0">
          <li className="breadcrumb-item">
            <Link href="/">หน้าหลัก</Link>
          </li>
          <li className="breadcrumb-item active" aria-current="page">
            {title}
          </li>
        </ol>
      </nav>
      <h1 className="h2 mb-2">
        <i className={`bi ${icon} me-2 text-primary`} />
        {title}
      </h1>
      <p className="text-secondary small">ปรับปรุงล่าสุด: {POLICY_DATE}</p>
      <div className="lead fs-6 mb-4">{intro}</div>

      <div className="card mb-4">
        <div className="card-body py-3">
          <div className="small fw-medium mb-2">สารบัญ</div>
          <ol className="small mb-0 ps-3 legal-toc">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-decoration-none">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="legal-body">
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="mb-4" style={{ scrollMarginTop: 80 }}>
            <h2 className="h5">
              {i + 1}. {s.title}
            </h2>
            {s.body}
          </section>
        ))}
      </div>

      <hr className="my-5" />
      <div className="d-flex flex-wrap gap-2 small">
        {LEGAL_LINKS.filter((l) => l.href !== current).map((l) => (
          <Link key={l.href} href={l.href} className="btn btn-sm btn-outline-secondary">
            {l.label}
          </Link>
        ))}
      </div>
    </main>
  );
}

/** Contact block built from Settings (falls back to the organisation name). */
export function ContactInfo({ s }: { s: Settings }) {
  return (
    <ul className="mb-0">
      <li>หน่วยงาน: {s.organizationName}</li>
      {s.privacyOfficer && <li>ผู้ประสานงานด้านข้อมูลส่วนบุคคล: {s.privacyOfficer}</li>}
      {s.address && <li>ที่อยู่: {s.address}</li>}
      {s.phone && <li>โทรศัพท์: {s.phone}</li>}
      {s.contactEmail && (
        <li>
          อีเมล: <a href={`mailto:${s.contactEmail}`}>{s.contactEmail}</a>
        </li>
      )}
    </ul>
  );
}
