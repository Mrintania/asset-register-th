import { currentUser } from "@/lib/guard";
import { fileAccess } from "@/lib/file-access";
import { prisma } from "@/lib/db";
import { isSectionScoped } from "@/lib/rbac";
import { assetScope } from "@/lib/scope";
import { readStoredFile, STORED_NAME_RE } from "@/lib/storage";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

// Photos of live assets in public categories are public by design (the public
// portal shows them). Names are random and immutable: browsers keep them a
// year, Cloudflare an hour (s-maxage) so a photo that later turns restricted
// — and is renamed by hideAssetPhotos() — drops off the edge within the hour
// even without an API purge. Everything else
// (restricted category, soft-deleted asset, orphan) is staff-only and never
// cached by a proxy.
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[name]">) {
  const { name } = await ctx.params;
  // Reject junk before it costs a DB query or a filesystem lookup.
  if (!STORED_NAME_RE.test(name)) return notFound();
  const access = await fileAccess(name);
  if (access === "staff") {
    const user = await currentUser();
    if (!user) return notFound();
    // A section officer gets staff-only photos of their own section's live assets only.
    if (
      isSectionScoped(user.role) &&
      !(await prisma.asset.count({
        where: { OR: [{ imageFileName: name }, { thumbFileName: name }], deletedAt: null, ...assetScope(user) },
      }))
    )
      return notFound();
  }
  const buf = await readStoredFile(name);
  if (!buf) return notFound();
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(buf.length),
      "Cache-Control": access === "public" ? "public, max-age=31536000, s-maxage=3600, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
