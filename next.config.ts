import type { NextConfig } from "next";

// Sent with every response. There is no Content-Security-Policy yet: the
// theme script in <head> and Next's own inline scripts need nonces first.
const securityHeaders = [
  // Don't let browsers guess a response's type.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // The app is never meant to be embedded in another site's frame.
  { key: "X-Frame-Options", value: "DENY" },
  // Outbound links (Solscan, Bubblemaps, token sites) learn the origin, not the token being viewed.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app uses none of these device features.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
