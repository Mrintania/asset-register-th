import Link from "next/link";
import { toQueryString } from "@/lib/params";

/** "All | A | B | …" link row that sets one query param (list pages). */
export function FilterPills<T extends string>({
  basePath,
  param,
  value,
  options,
  labels,
}: {
  basePath: string;
  param: string;
  value: T | undefined;
  options: readonly T[];
  labels: Record<T, string>;
}) {
  const pill = (v: T | undefined, label: string) => (
    <Link
      key={v ?? ""}
      href={`${basePath}${toQueryString({ [param]: v })}`}
      className={`btn btn-sm rounded-pill px-3 ${value === v ? "btn-primary" : "btn-outline-secondary"}`}
    >
      {label}
    </Link>
  );
  return (
    <div className="d-flex flex-wrap gap-2 mb-3 no-print">
      {pill(undefined, "ทั้งหมด")}
      {options.map((o) => pill(o, labels[o]))}
    </div>
  );
}
