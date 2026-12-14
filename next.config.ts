import type { NextConfig } from "next";

// O app web continua com `next start`. O desktop pede o servidor mínimo
// documentado em output.md e copia public/ e .next/static depois.
const desktopStandalone = process.env.CLARA_DESKTOP_STANDALONE === "1";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_BUILD_DIR || ".next",
  // Dev: Next bloqueia recursos /_next fora de localhost; libera loopback e LAN.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*"],
  serverExternalPackages: ["better-sqlite3"],
  ...(desktopStandalone
    ? {
        output: "standalone" as const,
        outputFileTracingIncludes: {
          "/*": ["./node_modules/better-sqlite3/**/*"],
        },
      }
    : {}),
  devIndicators: false,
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
