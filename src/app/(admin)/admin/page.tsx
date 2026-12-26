import { getSettings } from "@/lib/settings";
import { termsOf } from "@/lib/terms";
import { NextSteps } from "@/components/admin/NextSteps";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { can, isSectionScoped } from "@/lib/rbac";
import { assetScope } from "@/lib/scope";
import { assetStats } from "@/lib/stats";
import { ASSET_STATUSES, STATUS_LABEL, STATUS_VARIANT } from "@/lib/labels";
import { money, thaiDate, thaiDateLong, thaiDateTime } from "@/lib/thai-date";
import { StatCard } from "@/components/ui/StatCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

export const metadata = { title: "แดชบอร์ด" };

export default async function Dashboard() {
  const user = await requireUser("asset:read");
  const settings = await getSettings();
  const t = termsOf(settings);
  const today = new Date(new Date().toISOString().slice(0, 10));
  const scope = assetScope(user);
  const scoped = isSectionScoped(user.role);
  const [s, overdue, openRepairs, recent, byCategory] = await Promise.all([
    assetStats({ withValue: true, user }),
    prisma.assetMovement.findMany({
      where: {
        action: "BORROW",
        returnedAt: null,
        dueDate: { lt: today },
        asset: { deletedAt: null, status: "BORROWED", ...scope },
      },
      include: { asset: { select: { id: true, assetCode: true, assetName: true } } },
      orderBy: { dueDate: "asc" },
      take: 8,
    }),
    prisma.assetMaintenance.count({
      where: { status: { in: ["PENDING", "IN_PROGRESS"] }, asset: { deletedAt: null, ...scope } },
    }),
    prisma.asset.findMany({
      where: { deletedAt: null, ...scope },
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: { id: true, assetCode: true, assetName: true, status: true, updatedAt: true },
    }),
    prisma.assetCategory.findMany({
      select: {
        id: true,
        categoryName: true,
        icon: true,
        color: true,
        _count: { select: { assets: { where: { deletedAt: null, ...scope } } } },
      },
    }),
  ]);
  const cats = byCategory.filter((c) => c._count.assets > 0).sort((a, b) => b._count.assets - a._count.assets);
  const maxCat = Math.max(1, ...cats.map((c) => c._count.assets));
  const num = (n: number) => n.toLocaleString("th-TH");
  const pct = (n: number) => (s.total > 0 ? Math.round((n / s.total) * 100) : 0);
  const writable = can(user.role, "asset:write");
  const quick = [
    ...(writable
      ? [
          { href: "/admin/assets/new", label: "เพิ่มครุภัณฑ์", icon: "bi-plus-lg" },
          { href: "/admin/movements/new", label: "ย้าย / ยืม / คืน", icon: "bi-arrow-left-right" },
          { href: "/admin/maintenance/new", label: "แจ้งซ่อม", icon: "bi-tools" },
        ]
      : []),
    { href: "/admin/reports", label: "รายงาน", icon: "bi-file-earmark-text" },
    { href: "/admin/labels", label: "พิมพ์ป้าย QR", icon: "bi-qr-code" },
  ];

  return (
    <>
      <section className="dash-hero hero-gradient mb-4" aria-labelledby="dash-title">
        <div className="small text-white-50 mb-1">
          <i className="bi bi-calendar3 me-1" />
          {thaiDateLong(new Date())}
        </div>
        <h1 id="dash-title" className="h3 mb-1">
          สวัสดี {user.displayName}
        </h1>
        <p className="text-white-50 mb-3">
          {scoped ? `ภาพรวมครุภัณฑ์ ${user.sectionName ?? "—"}` : "ภาพรวมทะเบียนครุภัณฑ์"}
        </p>
        <div className="d-flex flex-wrap gap-2">
          {quick.map((q) => (
            <Link key={q.href} href={q.href} className="dash-quick">
              <i className={`bi ${q.icon}`} aria-hidden />
              {q.label}
            </Link>
          ))}
        </div>
      </section>

      {settings.nextSteps === "show" && can(user.role, "settings:write") && <NextSteps s={settings} />}

      {scoped && !user.sectionId && (
        <div className="alert alert-warning">
          <i className="bi bi-exclamation-triangle me-2" />
          บัญชีนี้ยังไม่ได้กำหนด{t.section} จึงยังไม่เห็นครุภัณฑ์ใด ๆ — กรุณาติดต่อผู้ดูแลระบบ
        </div>
      )}

      <div className="row g-3 mb-4">
        <div className="col-6 col-xl-3">
          <StatCard label="ครุภัณฑ์ทั้งหมด" value={num(s.total)} hint="รายการ" icon="bi-box-seam" href="/admin/assets" />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard label="มูลค่ารวม (ที่ยังใช้อยู่)" value={money(s.value)} hint="บาท" icon="bi-cash-stack" variant="success" />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="งานซ่อมค้าง"
            value={num(openRepairs)}
            hint="รอดำเนินการ / กำลังซ่อม"
            icon="bi-tools"
            variant="warning"
            href="/admin/maintenance?status=IN_PROGRESS"
          />
        </div>
        <div className="col-6 col-xl-3">
          <StatCard
            label="ยืมเกินกำหนด"
            value={num(overdue.length)}
            hint="รายการ"
            icon="bi-alarm"
            variant={overdue.length ? "danger" : "secondary"}
            href="/admin/movements"
          />
        </div>
      </div>

      <div className="row g-4">
        <div className="col-lg-5">
          <section className="card h-100" aria-labelledby="status-title">
            <div className="card-header d-flex justify-content-between align-items-center">
              <h2 id="status-title" className="h6 mb-0">
                สถานะครุภัณฑ์
              </h2>
              <Link
                href="/admin/assets"
                className="small fw-normal text-decoration-none"
                style={{ fontFamily: "var(--font-body)" }}
              >
                ทั้งหมด <i className="bi bi-arrow-right" />
              </Link>
            </div>
            <div className="card-body">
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
              <div className="row row-cols-2 g-2">
                {ASSET_STATUSES.map((st) => (
                  <div key={st} className="col">
                    <Link href={`/admin/assets?status=${st}`} className="status-tile text-decoration-none text-body">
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
        </div>
        <div className="col-lg-7">
          <section className="card h-100" aria-labelledby="cat-title">
            <div className="card-header">
              <h2 id="cat-title" className="h6 mb-0">
                จำนวนตามหมวดหมู่
              </h2>
            </div>
            <div className="card-body d-grid gap-3 align-content-start">
              {cats.length === 0 && (
                <div className="dash-empty">
                  <i className="bi bi-bar-chart" />
                  ยังไม่มีข้อมูล
                </div>
              )}
              {cats.map((c) => (
                <Link key={c.id} href={`/admin/assets?category=${c.id}`} className="d-block text-decoration-none text-body">
                  <div className="d-flex justify-content-between small mb-1">
                    <span className="text-truncate">
                      {c.icon} {c.categoryName}
                    </span>
                    <span className="fw-medium ms-2">{num(c._count.assets)}</span>
                  </div>
                  <div className="cat-bar" role="img" aria-label={`${c.categoryName} ${c._count.assets} รายการ`}>
                    <span style={{ width: `${(c._count.assets / maxCat) * 100}%`, background: c.color }} />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </div>

        <div className="col-lg-6">
          <section className="card h-100" aria-labelledby="overdue-title">
            <div className="card-header d-flex align-items-center gap-2">
              <i className="bi bi-alarm text-danger" aria-hidden />
              <h2 id="overdue-title" className="h6 mb-0">
                ยืมเกินกำหนดคืน
              </h2>
              {overdue.length > 0 && <span className="badge rounded-pill text-bg-danger ms-auto">{overdue.length}</span>}
            </div>
            <div className="small">
              {overdue.map((m) => (
                <Link key={m.id} href={`/admin/assets/${m.asset.id}`} className="dash-list-item">
                  <span
                    className="kpi-icon bg-danger-subtle text-danger-emphasis"
                    style={{ width: 36, height: 36, fontSize: "1rem" }}
                    aria-hidden
                  >
                    <i className="bi bi-person-exclamation" />
                  </span>
                  <span className="min-w-0 flex-grow-1">
                    <span className="d-block fw-medium text-truncate">{m.asset.assetName}</span>
                    <span className="d-block text-secondary text-truncate">
                      <code>{m.asset.assetCode}</code> · {m.borrowerName}
                    </span>
                  </span>
                  <span className="text-danger text-nowrap">คืน {thaiDate(m.dueDate)}</span>
                </Link>
              ))}
              {overdue.length === 0 && (
                <div className="dash-empty">
                  <i className="bi bi-check2-circle text-success" />
                  ไม่มีรายการเกินกำหนด
                </div>
              )}
            </div>
          </section>
        </div>
        <div className="col-lg-6">
          <section className="card h-100" aria-labelledby="recent-title">
            <div className="card-header d-flex align-items-center gap-2">
              <i className="bi bi-clock-history text-primary" aria-hidden />
              <h2 id="recent-title" className="h6 mb-0">
                แก้ไขล่าสุด
              </h2>
            </div>
            <div className="small">
              {recent.map((a) => (
                <Link key={a.id} href={`/admin/assets/${a.id}`} className="dash-list-item">
                  <span className="min-w-0 flex-grow-1">
                    <span className="d-block fw-medium text-truncate">{a.assetName}</span>
                    <span className="d-block text-secondary text-truncate">
                      <code>{a.assetCode}</code> · {thaiDateTime(a.updatedAt)}
                    </span>
                  </span>
                  <StatusBadge status={a.status} />
                </Link>
              ))}
              {recent.length === 0 && (
                <div className="dash-empty">
                  <i className="bi bi-inbox" />
                  ยังไม่มีครุภัณฑ์
                  {writable && (
                    <>
                      {" "}
                      — <Link href="/admin/assets/new">เพิ่มรายการแรก</Link>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
