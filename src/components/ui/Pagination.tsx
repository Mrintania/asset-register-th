import Link from "next/link";
import { MAX_PAGE, pageWindow, toQueryString } from "@/lib/params";

/** Server-rendered pagination: « ‹ 1 2 … n › » preserving current query params. */
export function Pagination({
  page,
  total,
  pageSize,
  basePath,
  params,
}: {
  page: number;
  total: number;
  pageSize: number;
  basePath: string;
  params: Record<string, string | undefined>;
}) {
  const totalPages = Math.min(MAX_PAGE, Math.max(1, Math.ceil(total / pageSize)));
  if (totalPages <= 1) return null;
  const href = (p: number) => `${basePath}${toQueryString({ ...params, page: p > 1 ? p : undefined })}`;
  const pages = pageWindow(page, totalPages);
  const item = (p: number, label: React.ReactNode, disabled: boolean, aria: string) => (
    <li className={`page-item ${disabled ? "disabled" : ""}`} key={aria}>
      {disabled ? (
        <span className="page-link">{label}</span>
      ) : (
        <Link className="page-link" href={href(p)} aria-label={aria}>
          {label}
        </Link>
      )}
    </li>
  );
  return (
    <nav aria-label="เลื่อนหน้า" className="no-print">
      <ul className="pagination pagination-sm justify-content-center flex-wrap mb-0">
        {item(1, "«", page === 1, "หน้าแรก")}
        {item(page - 1, "‹", page === 1, "ก่อนหน้า")}
        {pages.map((p, i) =>
          p === "…" ? (
            <li className="page-item disabled" key={`e${i}`}>
              <span className="page-link">…</span>
            </li>
          ) : (
            <li className={`page-item ${p === page ? "active" : ""}`} key={p}>
              <Link className="page-link" href={href(p)} aria-current={p === page ? "page" : undefined}>
                {p}
              </Link>
            </li>
          ),
        )}
        {item(page + 1, "›", page === totalPages, "ถัดไป")}
        {item(totalPages, "»", page === totalPages, "หน้าสุดท้าย")}
      </ul>
    </nav>
  );
}
