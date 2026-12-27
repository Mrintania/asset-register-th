/* eslint-disable @next/next/no-img-element -- images are already resized server-side by sharp */
import { fileUrl } from "@/lib/storage-url";

/** 56px thumbnail, or a category-emoji avatar when there's no photo (SRS §5.4). */
export function AssetThumb({
  thumbFileName,
  icon,
  color,
  alt,
}: {
  thumbFileName: string | null;
  icon: string;
  color: string;
  alt: string;
}) {
  const src = fileUrl(thumbFileName);
  if (src) return <img src={src} alt={alt} className="asset-thumb" loading="lazy" />;
  return (
    <span className="asset-avatar" style={{ background: `${color}1a` }} role="img" aria-label={alt}>
      {icon}
    </span>
  );
}
