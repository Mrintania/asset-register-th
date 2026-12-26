"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { COOKIE_NOTICE_KEY } from "./cookie-notice-key";

/**
 * Informational banner — the site only uses strictly necessary cookies, so
 * there is nothing to opt in or out of. Dismissal is remembered in
 * localStorage (not a cookie); storage errors just mean it shows again.
 */
function seen(): boolean {
  try {
    return !!localStorage.getItem(COOKIE_NOTICE_KEY);
  } catch {
    return false;
  }
}
const noSubscribe = () => () => {};

export function CookieNotice() {
  // Server render (and hydration) assume "seen" so nothing flashes; the
  // client snapshot then shows the banner to first-time visitors.
  const alreadySeen = useSyncExternalStore(noSubscribe, seen, () => true);
  const [dismissed, setDismissed] = useState(false);
  // The policy pages it links to don't exist for visitors until setup is done.
  const path = usePathname();
  if (alreadySeen || dismissed || path === "/setup") return null;
  const dismiss = () => {
    try {
      localStorage.setItem(COOKIE_NOTICE_KEY, "1");
    } catch {}
    setDismissed(true);
  };
  return (
    <div className="position-fixed bottom-0 start-0 end-0 p-3 no-print" style={{ zIndex: 1080 }} role="region" aria-label="ประกาศการใช้คุกกี้">
      <div className="container" style={{ maxWidth: 920 }}>
        <div className="card shadow border-0">
          <div className="card-body d-flex flex-column flex-md-row align-items-md-center gap-3 small">
            <i className="bi bi-cookie fs-4 text-primary d-none d-md-block" aria-hidden />
            <div className="flex-grow-1">
              เว็บไซต์นี้ใช้<strong>เฉพาะคุกกี้ที่จำเป็น</strong>ต่อการเข้าสู่ระบบและความปลอดภัย ไม่มีคุกกี้โฆษณาหรือติดตามตัวบุคคล ·{" "}
              <Link href="/cookies">นโยบายคุกกี้</Link> · <Link href="/privacy">นโยบายความเป็นส่วนตัว</Link>
            </div>
            <button type="button" className="btn btn-primary btn-sm px-4 text-nowrap" onClick={dismiss}>
              รับทราบ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
