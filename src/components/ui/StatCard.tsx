import Link from "next/link";

export function StatCard({
  label,
  value,
  icon,
  variant = "primary",
  href,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  icon: string;
  variant?: string;
  href?: string;
  hint?: string;
}) {
  const body = (
    <div className={`card stat-card stat-card-${variant} h-100`}>
      <div className="card-body">
        <div className="d-flex align-items-start justify-content-between gap-2 mb-2">
          <div className="small text-secondary">{label}</div>
          <span className={`stat-icon bg-${variant}-subtle text-${variant}-emphasis`} aria-hidden>
            <i className={`bi ${icon}`} />
          </span>
        </div>
        <div className="stat-value">{value}</div>
        {hint && <div className="small text-secondary">{hint}</div>}
        {href && (
          <div className="stat-more small mt-2">
            ดูรายการ <i className="bi bi-arrow-right" />
          </div>
        )}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="stat-link text-decoration-none text-body d-block h-100">
      {body}
    </Link>
  ) : (
    body
  );
}
