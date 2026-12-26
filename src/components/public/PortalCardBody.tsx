/** Shared inner layout for the two landing-page portal cards (SRS §5.1). */
export function PortalCardBody({
  icon,
  title,
  badge,
  variant,
  description,
  features,
  cta,
}: {
  /** Bootstrap Icons class, e.g. "bi-search". */
  icon: string;
  title: string;
  badge: string;
  variant: "success" | "primary";
  description: React.ReactNode;
  features: string[];
  cta: string;
}) {
  return (
    <div className="card-body p-4 p-lg-5 d-flex flex-column">
      <div className="d-flex align-items-center gap-3 mb-3">
        <span className={`portal-icon bg-${variant}-subtle text-${variant}`} aria-hidden>
          <i className={`bi ${icon}`} />
        </span>
        <div className="min-w-0">
          <div className={`small fw-medium text-${variant}-emphasis text-uppercase portal-eyebrow`}>{badge}</div>
          <h3 className="h4 mb-0">{title}</h3>
        </div>
      </div>
      <p className="text-secondary mb-3">{description}</p>
      <ul className="list-unstyled small mb-4 d-grid gap-2">
        {features.map((f) => (
          <li key={f} className="d-flex gap-2">
            <i className={`bi bi-check2-circle text-${variant}`} aria-hidden />
            {f}
          </li>
        ))}
      </ul>
      <div className="mt-auto">
        <span className={`btn btn-${variant} rounded-pill px-4 portal-cta`}>
          {cta} <i className="bi bi-arrow-right ms-1" />
        </span>
      </div>
    </div>
  );
}
