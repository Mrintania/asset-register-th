/** Full-width "nothing here" row for an empty table body. */
export function EmptyRow({
  colSpan,
  children,
  icon,
  className = "py-4",
}: {
  colSpan: number;
  children: React.ReactNode;
  icon?: string;
  className?: string;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className={`text-center text-secondary ${className}`}>
        {icon && <i className={`bi ${icon} fs-2 d-block mb-2`} />}
        {children}
      </td>
    </tr>
  );
}
