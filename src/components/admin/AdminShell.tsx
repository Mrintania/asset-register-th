"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import Modal from "react-bootstrap/Modal";
import Offcanvas from "react-bootstrap/Offcanvas";
import type { Role } from "@prisma/client";
import { can, type Capability } from "@/lib/rbac";
import { OrgLogo } from "@/components/ui/OrgLogo";
import { useTerms } from "@/components/ui/TermsProvider";
import { roleLabel } from "@/lib/terms";

type NavItem = { href: string; label: string; icon: string; cap: Capability };

const SECTIONS = "/admin/sections"; // labelled with the organisation's own word

const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "ภาพรวม",
    items: [
      { href: "/admin", label: "แดชบอร์ด", icon: "bi-grid-1x2", cap: "asset:read" },
      { href: "/admin/help", label: "คู่มือใช้งาน", icon: "bi-book", cap: "asset:read" },
    ],
  },
  {
    group: "งานครุภัณฑ์",
    items: [
      { href: "/admin/assets", label: "ครุภัณฑ์", icon: "bi-box-seam", cap: "asset:read" },
      { href: "/admin/movements", label: "ย้าย / ยืม / คืน", icon: "bi-arrow-left-right", cap: "asset:read" },
      { href: "/admin/maintenance", label: "ซ่อมบำรุง", icon: "bi-tools", cap: "asset:read" },
      { href: "/admin/reports", label: "รายงาน", icon: "bi-file-earmark-text", cap: "asset:read" },
      { href: "/admin/labels", label: "ป้าย QR", icon: "bi-qr-code", cap: "asset:read" },
    ],
  },
  {
    group: "ข้อมูลหลัก",
    items: [
      { href: "/admin/categories", label: "หมวดหมู่", icon: "bi-tags", cap: "master:read" },
      { href: SECTIONS, label: "", icon: "bi-diagram-3", cap: "master:read" },
    ],
  },
  {
    group: "ผู้ดูแลระบบ",
    items: [
      { href: "/admin/users", label: "ผู้ใช้งาน", icon: "bi-people", cap: "user:manage" },
      { href: "/admin/audit", label: "ประวัติการใช้งาน", icon: "bi-journal-text", cap: "audit:read" },
      { href: "/admin/backup", label: "สำรองข้อมูล", icon: "bi-database-down", cap: "backup:manage" },
      { href: "/admin/settings", label: "ตั้งค่าระบบ", icon: "bi-gear", cap: "settings:write" },
      { href: "/admin/status", label: "สถานะระบบ", icon: "bi-heart-pulse", cap: "settings:write" },
    ],
  },
];

const isActive = (path: string, href: string) =>
  href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`);

/** First visible character of the name — Thai names may start with a leading vowel/mark, so skip those. */
function initial(name: string): string {
  const ch = [...name.trim()].find((c) => /[\p{L}\p{N}]/u.test(c) && !/[ะ-ฺเ-๎]/.test(c));
  return (ch ?? "?").toUpperCase();
}

function NavLinks({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const path = usePathname();
  const t = useTerms();
  return (
    <nav className="admin-nav" aria-label="เมนูระบบจัดการ">
      {NAV.map(({ group, items }) => {
        const visible = items.filter((n) => can(role, n.cap));
        if (!visible.length) return null;
        return (
          <div key={group} className="admin-nav-group">
            <div className="admin-nav-heading">{group}</div>
            {visible.map((n) => {
              const active = isActive(path, n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`admin-nav-link${active ? " active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  onClick={onNavigate}
                >
                  <i className={`bi ${n.icon}`} aria-hidden />
                  <span className="text-truncate">{n.href === SECTIONS ? t.section : n.label}</span>
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

function LogoutSubmit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-danger" type="submit" disabled={pending} autoFocus>
      {pending ? (
        <span className="spinner-border spinner-border-sm me-2" aria-hidden />
      ) : (
        <i className="bi bi-box-arrow-right me-2" />
      )}
      ออกจากระบบ
    </button>
  );
}

/** Staff layout chrome: sidebar (desktop) / off-canvas menu (mobile), top bar, logout confirm. */
export function AdminShell({
  role,
  displayName,
  sectionName,
  brandInfo,
  portal,
  logout,
  children,
}: {
  role: Role;
  displayName: string;
  sectionName: string | null;
  brandInfo: { logo: string; systemName: string; orgName: string };
  portal: boolean;
  logout: () => Promise<void>;
  children: React.ReactNode;
}) {
  const t = useTerms();
  const [open, setOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const path = usePathname();
  const current = NAV.flatMap((g) => g.items).find((n) => isActive(path, n.href));

  const brand = (
    <Link href="/admin" className="admin-brand" onClick={() => setOpen(false)}>
      <OrgLogo src={brandInfo.logo} size={38} />
      <span className="lh-sm min-w-0">
        <span className="d-block fw-medium text-truncate">{brandInfo.systemName}</span>
        <small className="d-block text-truncate">{brandInfo.orgName}</small>
      </span>
    </Link>
  );
  const avatar = (
    <span className="admin-avatar" aria-hidden>
      {initial(displayName)}
    </span>
  );
  const askLogout = () => {
    setOpen(false);
    setConfirmLogout(true);
  };
  const userBox = (
    <div className="admin-userbox">
      <div className="d-flex align-items-center gap-2 mb-2">
        {avatar}
        <div className="min-w-0 lh-sm">
          <div className="small fw-medium text-truncate">{displayName}</div>
          <div className="admin-userbox-role text-truncate">
            {roleLabel(role, t)}
            {sectionName && <> · {sectionName}</>}
          </div>
        </div>
      </div>
      <div className="d-flex gap-1">
        <Link
          href="/admin/account"
          className="admin-userbox-btn"
          title="บัญชีของฉัน / MFA"
          aria-label="บัญชีของฉัน"
          onClick={() => setOpen(false)}
        >
          <i className="bi bi-person-gear" />
        </Link>
        {portal && (
          <Link href="/" className="admin-userbox-btn" title="หน้าสาธารณะ" aria-label="หน้าสาธารณะ">
            <i className="bi bi-globe2" />
          </Link>
        )}
        <button className="admin-userbox-btn admin-userbox-logout flex-grow-1" type="button" onClick={askLogout}>
          <i className="bi bi-box-arrow-right me-1" />
          ออกจากระบบ
        </button>
      </div>
    </div>
  );

  return (
    <div className="admin-shell d-lg-flex">
      {/* Desktop sidebar */}
      <aside className="admin-sidebar d-none d-lg-flex flex-column position-sticky top-0 vh-100 no-print">
        <div className="admin-sidebar-brand">{brand}</div>
        <div className="flex-grow-1 overflow-auto px-3 pb-3">
          <NavLinks role={role} />
        </div>
        <div className="p-3">{userBox}</div>
      </aside>

      <div className="flex-grow-1 min-w-0 d-flex flex-column">
        {/* Top bar — mobile: menu + brand; desktop: breadcrumb + search + quick actions */}
        <header className="admin-topbar sticky-top no-print">
          <button className="btn btn-light d-lg-none" onClick={() => setOpen(true)} aria-label="เปิดเมนู">
            <i className="bi bi-list fs-5" />
          </button>
          <div className="d-lg-none min-w-0">{brand}</div>
          <div className="d-none d-lg-flex align-items-center gap-2 small text-secondary min-w-0">
            <i className="bi bi-house-door" aria-hidden />
            <span>ระบบจัดการ</span>
            {current && current.href !== "/admin" && (
              <>
                <i className="bi bi-chevron-right" style={{ fontSize: ".7rem" }} aria-hidden />
                <span className="text-body fw-medium text-truncate">{current.href === SECTIONS ? t.section : current.label}</span>
              </>
            )}
          </div>

          <div className="ms-auto d-flex align-items-center gap-2">
            <form action="/admin/assets" method="get" role="search" className="admin-search d-none d-md-flex">
              <i className="bi bi-search" aria-hidden />
              <input name="q" type="search" placeholder="ค้นหาครุภัณฑ์…" aria-label="ค้นหาครุภัณฑ์" maxLength={100} />
            </form>
            <Link href="/admin/assets" className="btn btn-light d-md-none" aria-label="ค้นหาครุภัณฑ์">
              <i className="bi bi-search" />
            </Link>
            {can(role, "asset:write") && (
              <Link
                href="/admin/assets/new"
                className="btn btn-primary d-none d-sm-inline-flex align-items-center rounded-pill px-3"
              >
                <i className="bi bi-plus-lg me-1" />
                เพิ่มครุภัณฑ์
              </Link>
            )}
            <Link
              href="/admin/account"
              className="d-none d-lg-inline-flex text-decoration-none"
              title={`${displayName} — บัญชีของฉัน`}
            >
              {avatar}
            </Link>
          </div>
        </header>

        {children}
      </div>

      <Offcanvas show={open} onHide={() => setOpen(false)} placement="start" className="admin-offcanvas" style={{ width: 288 }}>
        <Offcanvas.Header closeButton closeVariant="white" className="admin-sidebar-brand">
          {brand}
        </Offcanvas.Header>
        <Offcanvas.Body className="d-flex flex-column px-3 pt-0">
          <NavLinks role={role} onNavigate={() => setOpen(false)} />
          <div className="mt-auto pt-3">{userBox}</div>
        </Offcanvas.Body>
      </Offcanvas>

      <Modal show={confirmLogout} onHide={() => setConfirmLogout(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title as="h5">
            <i className="bi bi-box-arrow-right me-2 text-danger" />
            ออกจากระบบ
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          ต้องการออกจากระบบใช่หรือไม่?
          <div className="small text-secondary mt-1">ครั้งต่อไปต้องเข้าสู่ระบบใหม่อีกครั้ง</div>
        </Modal.Body>
        <Modal.Footer>
          <button className="btn btn-light" type="button" onClick={() => setConfirmLogout(false)}>
            ยกเลิก
          </button>
          <form action={logout}>
            <LogoutSubmit />
          </form>
        </Modal.Footer>
      </Modal>
    </div>
  );
}
