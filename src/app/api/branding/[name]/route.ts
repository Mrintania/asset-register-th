import { getSettings } from "@/lib/settings";
import { LOGO_NAME_RE, readStoredFile } from "@/lib/storage";

// The emblem is public (login page, public portal), but only the one in use.
// Its name is a content hash, so it can be cached for good.
export async function GET(_req: Request, ctx: RouteContext<"/api/branding/[name]">) {
  const { name } = await ctx.params;
  const buf = LOGO_NAME_RE.test(name) && (await getSettings()).logoFile === name ? await readStoredFile(name) : null;
  if (!buf) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(buf.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
