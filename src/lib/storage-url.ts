// Client-safe URL helper (lib/storage.ts is server-only).
/** Emblem shown on every page: the uploaded one, or the neutral icon. */
export const logoUrl = (logoFile: string) => (logoFile ? `/api/branding/${logoFile}` : "/logo.png");

export const fileUrl = (name: string | null | undefined) => (name ? `/api/files/${name}` : null);
