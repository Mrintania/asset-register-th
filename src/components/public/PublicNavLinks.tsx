"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "หน้าแรก", icon: "bi-house", exact: true },
  { href: "/assets", label: "ค้นหาครุภัณฑ์", icon: "bi-search" },
  { href: "/verify", label: "ตรวจสอบป้าย", icon: "bi-qr-code-scan" },
] as const;

/** Public navbar links with the current section highlighted. */
export function PublicNavLinks({ portal }: { portal: boolean }) {
  const path = usePathname();
  return (
    <>
      {LINKS.filter(() => portal).map((l) => {
        const active = "exact" in l ? path === l.href : path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`nav-link public-nav-link${active ? " active" : ""}`}
            aria-current={active ? "page" : undefined}
            title={l.label}
          >
            <i className={`bi ${l.icon}`} aria-hidden />
            <span className="d-none d-md-inline ms-1">{l.label}</span>
          </Link>
        );
      })}
    </>
  );
}
