import QRCode from "qrcode";
import { LruCache } from "@/lib/lru-cache";
import { VERIFICATION_CODE_RE as CODE_RE } from "@/lib/qr-code";

// QR → public verification page for a sticker. Code format is fixed, so the
// input can't be used to make us encode arbitrary content.

// A label sheet asks for up to 240 codes at once and reprints are common.
// ~2 KB per SVG → at most ~4 MB held.
const svgs = new LruCache<string>(2_000);

export async function GET(_req: Request, ctx: RouteContext<"/api/qr/[code]">) {
  const { code } = await ctx.params;
  if (!CODE_RE.test(code)) return new Response("Bad code", { status: 400 });
  const svg = await svgs.getOrSet(code, () => {
    const base = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
    return QRCode.toString(`${base}/verify/${code}`, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
  });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
