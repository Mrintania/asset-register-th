// Client-safe URL helper (lib/storage.ts is server-only).
export const fileUrl = (name: string | null | undefined) => (name ? `/api/files/${name}` : null);
