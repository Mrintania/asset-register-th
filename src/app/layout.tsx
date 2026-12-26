import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Mitr, Noto_Sans_Thai } from "next/font/google";
import "@/styles/theme.scss";
import "bootstrap-icons/font/bootstrap-icons.css";
import { getSettings, SETTING_DEFAULTS } from "@/lib/settings";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { CookieNotice } from "@/components/public/CookieNotice";

// next/font downloads at build time and self-hosts → no runtime CDN, works on intranet.
const heading = Mitr({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-heading",
  display: "swap",
});
const body = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  variable: "--font-body",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  // Never at build time: there is no database there and the names would be baked in.
  await connection();
  const s = await getSettings().catch(() => SETTING_DEFAULTS);
  return {
    title: { default: s.systemName, template: `%s | ${s.systemName}` },
    description: `ระบบบันทึก ตรวจสอบ ติดตาม และบริหารจัดการครุภัณฑ์ ${s.organizationName}`,
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = { themeColor: "#1d3f72", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Bootstrap's reboot sets `scroll-behavior: smooth` on :root; the attribute
    // tells Next to switch it off during route transitions (jump, not glide).
    <html lang="th" className={`${heading.variable} ${body.variable}`} data-scroll-behavior="smooth">
      <body>
        <ToastProvider>{children}</ToastProvider>
        <CookieNotice />
      </body>
    </html>
  );
}
