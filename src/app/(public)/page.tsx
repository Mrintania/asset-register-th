import { requirePortal } from "@/lib/portal";
import Link from "next/link";
import { assetStats } from "@/lib/stats";
import { OrgLogo } from "@/components/ui/OrgLogo";
import { logoUrl } from "@/lib/storage-url";
import type { Terms } from "@/lib/terms";
import { getSettings, getTerms } from "@/lib/settings";
import { ASSET_STATUSES, STATUS_LABEL, STATUS_VARIANT } from "@/lib/labels";
import { AdminPortalCard } from "@/components/public/AdminPortalCard";
import { PortalCardBody } from "@/components/public/PortalCardBody";
import { QrScanButton } from "@/components/assets/QrScanButton";

const num = (n: number) => n.toLocaleString("th-TH");

/** Quick filters under the hero search box. */
const QUICK_STATUSES = ["ACTIVE", "BORROWED", "IN_REPAIR", "DAMAGED"] as const;

const steps = (t: Terms) => [
  { icon: "bi-qr-code-scan", title: "สแกนหรือค้นหา", text: `สแกน QR บนป้ายครุภัณฑ์ หรือพิมพ์${t.assetCode} ชื่อ ยี่ห้อ รุ่น` },
  { icon: "bi-card-checklist", title: "ดูรายละเอียด", text: `รูปภาพจริง สถานะ หมวดหมู่ ${t.section}ที่รับผิดชอบ และข้อมูลจำเพาะ` },
  { icon: "bi-patch-check", title: "ยืนยันความถูกต้อง", text: "ตรวจรหัสตรวจสอบเทียบกับทะเบียน เพื่อยืนยันว่าป้ายเป็นของจริง" },
];

export default async function Landing() {
  const user = await requirePortal("/admin");
  const t = await getTerms();
  const [s, settings] = await Promise.all([assetStats({ withValue: false, publicOnly: true }), getSettings()]);
  const pct = (n: number) => (s.total > 0 ? Math.round((n / s.total) * 100) : 0);
  const kpis = [
    { label: "ครุภัณฑ์ทั้งหมด", value: s.total, icon: "bi-box-seam", variant: "primary", href: "/assets" },
    { label: "ใช้งานปกติ", value: s.status.ACTIVE, icon: "bi-check2-circle", variant: "success", href: "/assets?status=ACTIVE" },
    { label: "หมวดหมู่", value: s.categories, icon: "bi-tags", variant: "info", href: "/assets" },
    { label: t.section, value: s.locations, icon: "bi-geo-alt", variant: "warning", href: "/assets" },
  ] as const;

  return (
    <>
      <section className="hero-gradient hero-landing" aria-labelledby="hero-title">
        <div className="container pt-4 pt-lg-5">
          <div className="row g-4 g-xl-5 align-items-center">
            <div className="col-lg-7 text-center text-lg-start">
              <div className="hero-eyebrow mb-3">
                <OrgLogo src={logoUrl(settings.logoFile)} size={28} />
                <span className="text-truncate">{settings.organizationName}</span>
              </div>
              <h1 id="hero-title" className="hero-title mb-3">
                {settings.systemName}
              </h1>
              <p className="lead text-white-50 mb-4 mx-auto mx-lg-0" style={{ maxWidth: 560 }}>
                ระบบบันทึก ตรวจสอบ ติดตาม และบริหารจัดการครุภัณฑ์ — ค้นหาและตรวจสอบได้ทันทีโดยไม่ต้องเข้าสู่ระบบ
              </p>

              <form action="/assets" method="get" role="search" className="hero-search mx-auto mx-lg-0">
                <i className="bi bi-search text-secondary" aria-hidden />
                <input
                  name="q"
                  type="search"
                  className="form-control border-0 shadow-none"
                  placeholder={`ค้นหา${t.assetCode} ชื่อ ยี่ห้อ รุ่น…`}
                  aria-label="ค้นหาครุภัณฑ์"
                  maxLength={100}
                />
                <button className="btn btn-warning fw-medium px-3 px-sm-4">ค้นหา</button>
              </form>

              <div className="d-flex flex-wrap justify-content-center justify-content-lg-start align-items-center gap-2 mt-3">
                <span className="small text-white-50 me-1">ค้นหาด่วน:</span>
                {QUICK_STATUSES.map((st) => (
                  <Link key={st} href={`/assets?status=${st}`} className="hero-chip">
                    <span className={`status-dot bg-${STATUS_VARIANT[st]}`} />
                    {STATUS_LABEL[st]}
                  </Link>
                ))}
              </div>
            </div>

            <div className="col-lg-5">
              <div className="hero-verify p-4 p-xl-5">
                <div className="d-flex align-items-center gap-3 mb-3">
                  <span className="hero-verify-icon" aria-hidden>
                    <i className="bi bi-qr-code-scan" />
                  </span>
                  <div className="text-start">
                    <h2 className="h5 mb-0">ตรวจสอบจากป้ายครุภัณฑ์</h2>
                    <div className="small text-white-50">สแกน QR บนป้าย หรือกรอกรหัสตรวจสอบ / {t.assetCode}</div>
                  </div>
                </div>
                <QrScanButton hrefPrefix="/verify/" className="btn btn-light text-primary fw-medium w-100 py-2 rounded-pill" />
                <div className="hero-divider my-3">หรือกรอกรหัส</div>
                <form action="/verify" method="get" className="d-flex gap-2">
                  <input
                    name="code"
                    className="form-control rounded-pill px-3"
                    placeholder="เช่น K7Q2-M9TX-4P"
                    aria-label="รหัสตรวจสอบ"
                    maxLength={64}
                    required
                  />
                  <button className="btn btn-outline-light fw-medium text-nowrap rounded-pill px-3">
                    <i className="bi bi-patch-check me-1" />
                    ตรวจสอบ
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container landing-overlap">
        <div className="row row-cols-2 row-cols-lg-4 g-3">
          {kpis.map((k) => (
            <div key={k.label} className="col">
              <Link href={k.href} className="card kpi-card h-100 text-decoration-none text-body">
                <div className="card-body d-flex align-items-center gap-3">
                  <span className={`kpi-icon bg-${k.variant}-subtle text-${k.variant}-emphasis`} aria-hidden>
                    <i className={`bi ${k.icon}`} />
                  </span>
                  <div className="min-w-0">
                    <div className="kpi-value">{num(k.value)}</div>
                    <div className="small text-secondary lh-sm">{k.label}</div>
                  </div>
                </div>
              </Link>
            </div>
          ))}
        </div>

        <section className="card mt-4" aria-labelledby="overview-title">
          <div className="card-body p-4">
            <div className="d-flex flex-wrap align-items-baseline justify-content-between gap-2 mb-3">
              <h2 id="overview-title" className="h5 mb-0">
                สถานะครุภัณฑ์
              </h2>
              <Link href="/assets" className="small text-decoration-none">
                ดูรายการทั้งหมด <i className="bi bi-arrow-right" />
              </Link>
            </div>
            <div className="status-bar mb-3" role="img" aria-label="สัดส่วนครุภัณฑ์ตามสถานะ">
              {s.total > 0 &&
                ASSET_STATUSES.filter((st) => s.status[st] > 0).map((st) => (
                  <span
                    key={st}
                    className={`bg-${STATUS_VARIANT[st]}`}
                    style={{ width: `${(s.status[st] / s.total) * 100}%` }}
                    title={`${STATUS_LABEL[st]} ${num(s.status[st])}`}
                  />
                ))}
            </div>
            <div className="row row-cols-2 row-cols-md-3 row-cols-xl-6 g-2">
              {ASSET_STATUSES.map((st) => (
                <div key={st} className="col">
                  <Link href={`/assets?status=${st}`} className="status-tile text-decoration-none text-body">
                    <span className={`status-dot bg-${STATUS_VARIANT[st]}`} />
                    <span className="min-w-0">
                      <span className="d-block small text-secondary text-truncate">{STATUS_LABEL[st]}</span>
                      <span className="fw-medium">{num(s.status[st])}</span>
                      <span className="small text-secondary ms-1">({pct(s.status[st])}%)</span>
                    </span>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mt-5" aria-labelledby="portals-title">
          <div className="text-center mb-4">
            <h2 id="portals-title" className="h4 mb-1">
              เลือกทางเข้าใช้งาน
            </h2>
            <p className="text-secondary mb-0">ผู้ใช้งานทั่วไปดูข้อมูลได้ทันที · เจ้าหน้าที่เข้าสู่ระบบเพื่อจัดการทะเบียน</p>
          </div>
          <div className="row row-cols-1 row-cols-md-2 g-4">
            <div className="col">
              <Link href="/assets" className="card portal-card portal-card-success h-100 text-decoration-none text-body">
                <PortalCardBody
                  icon="bi-search"
                  title="ตรวจสอบครุภัณฑ์"
                  badge="Public Portal"
                  variant="success"
                  description="สำหรับผู้ใช้งานทั่วไป — เปิดดูได้โดยไม่ต้องเข้าสู่ระบบ"
                  features={[
                    `ค้นหาและกรองตามสถานะ หมวดหมู่ ${t.section}`,
                    "ดูรูปภาพจริงและรายละเอียดครุภัณฑ์",
                    "ตรวจสอบความถูกต้องจากป้าย QR",
                  ]}
                  cta="เริ่มค้นหา"
                />
              </Link>
            </div>
            <div className="col">
              <AdminPortalCard signedInAs={user?.displayName ?? null} />
            </div>
          </div>
        </section>

        <section className="mt-5" aria-labelledby="steps-title">
          <h2 id="steps-title" className="h4 text-center mb-4">
            ตรวจสอบครุภัณฑ์ใน 3 ขั้นตอน
          </h2>
          <ol className="row row-cols-1 row-cols-md-3 g-3 list-unstyled mb-0">
            {steps(t).map((st, i) => (
              <li key={st.title} className="col">
                <div className="step-card h-100">
                  <div className="d-flex align-items-center gap-3 mb-2">
                    <span className="step-num" aria-hidden>
                      {i + 1}
                    </span>
                    <i className={`bi ${st.icon} fs-4 text-primary`} aria-hidden />
                  </div>
                  <h3 className="h6 mb-1">{st.title}</h3>
                  <p className="small text-secondary mb-0">{st.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
