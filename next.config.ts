import type { NextConfig } from "next";
import { RUTAS_NONCE, politica } from "./lib/csp";

const cabeceras = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: cabeceras },
      // Las demás páginas reciben la CSP con nonce en proxy.ts
      { source: `/((?!(?:${RUTAS_NONCE.join("|")})(?:/|$)).*)`, headers: [{ key: "Content-Security-Policy", value: politica() }] },
      // Páginas con datos privados o enlaces secretos: que los buscadores no las indexen
      ...["/panel/:path*", "/admin/:path*", "/firmar/:path*", "/llegada/:path*", "/api/:path*"].map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ];
  },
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
