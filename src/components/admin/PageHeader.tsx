export function PageHeader({
  title,
  subtitle,
  icon,
  actions,
}: {
  title: string;
  subtitle?: React.ReactNode;
  icon?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-header d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
      <div className="d-flex align-items-center gap-3 min-w-0">
        {icon && (
          <span className="page-header-icon" aria-hidden>
            <i className={`bi ${icon}`} />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="h4 mb-0">{title}</h1>
          {subtitle && <div className="text-secondary small mt-1">{subtitle}</div>}
        </div>
      </div>
      {actions && <div className="d-flex flex-wrap gap-2 no-print">{actions}</div>}
    </div>
  );
}
