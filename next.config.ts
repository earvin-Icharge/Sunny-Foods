import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null;
const supabaseHost = supabaseUrl ? supabaseUrl.hostname : "localhost";
// https on the real system; the local test copy's stand-in storage answers on http (a product photo must not stop a page there)
const supabaseProtocol: "http" | "https" = supabaseUrl?.protocol === "http:" ? "http" : "https";

const nextConfig: NextConfig = {
  // Every screen depends on who is logged in, so pages are rendered per request.
  cacheComponents: false,
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  images: {
    remotePatterns: [{ protocol: supabaseProtocol, hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }],
  },
  outputFileTracingIncludes: { "/**": ["./messages/**/*.json", "./messages/**/changelog.md", "./CHANGELOG.md"] },
  serverExternalPackages: ["postgres", "exceljs", "web-push"],
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
