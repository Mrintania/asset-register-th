import Image from "next/image";

/** The organisation's emblem. Decorative: its name is always written beside it. */
export function OrgLogo({ src, size, className }: { src: string; size: number; className?: string }) {
  // Already small and served by the app itself, so skip the image optimiser.
  return <Image src={src} alt="" width={size} height={size} priority unoptimized className={className} style={{ objectFit: "contain" }} />;
}
