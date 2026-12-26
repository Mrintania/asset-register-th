import type { NextConfig } from "next";

// HTML pages get a per-request nonce CSP from src/proxy.ts. This static one
// covers what the proxy doesn't run for — API responses (CSV/PDF/JSON) —
// and allows no scripts at all. Routes that need something else (photos, QR)
// set their own.
const API_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Native modules: never bundle, never resolve for the client graph.
  serverExternalPackages: ["sharp", "@node-rs/argon2", "@react-pdf/renderer"],
  experimental: {
    // Keep prerendered responses in memory: in the image the app can't write its own files.
    isrFlushToDisk: false,
    // Images are compressed client-side first; server hard limit is 10 MB.
    serverActions: { bodySizeLimit: "11mb" },
  },
  sassOptions: {
    // Bootstrap 5.3 still uses @import and global Sass functions.
    quietDeps: true,
    silenceDeprecations: ["import", "global-builtin", "color-functions", "if-function"],
  },
  async redirects() {
    // The section page used to live at /admin/locations.
    return [{ source: "/admin/locations", destination: "/admin/sections", permanent: true }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
          // Isolate the browsing context from cross-origin windows (tab-nabbing, XS-Leaks).
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "Content-Security-Policy", value: API_CSP }],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "Cache-Control", value: "no-store, private" }],
      },
    ];
  },
};

export default nextConfig;
