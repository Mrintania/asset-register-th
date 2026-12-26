import Link from "next/link";

export const LEGAL_LINKS = [
  { href: "/privacy", label: "นโยบายความเป็นส่วนตัว" },
  { href: "/cookies", label: "นโยบายคุกกี้" },
  { href: "/terms", label: "นโยบายเว็บไซต์" },
  { href: "/disclaimer", label: "ข้อจำกัดความรับผิดชอบ" },
] as const;

/** Copyright + legal links + credit — shared by every footer. */
export function SiteCredit({ orgName, light = false, className = "" }: { orgName: string; light?: boolean; className?: string }) {
  const muted = light ? "text-white-50" : "text-secondary";
  return (
    <div className={`small ${muted} ${className}`}>
      <nav aria-label="นโยบายและข้อกำหนด" className="d-flex flex-wrap justify-content-center column-gap-3 row-gap-1 mb-1">
        {LEGAL_LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={`${muted} text-decoration-none`}>
            {l.label}
          </Link>
        ))}
      </nav>
      <div>
        Copyright © {new Date().getFullYear() + 543} {orgName} สงวนลิขสิทธิ์
      </div>
      <div>Design &amp; Develop by SM3.Pornsupat Vutisuwan</div>
    </div>
  );
}
