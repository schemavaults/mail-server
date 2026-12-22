import type { NextConfig } from "next";
// Relative path with its extension: Node's own TypeScript resolver may load
// this config, outside the bundler and its `@/` alias.
import { getBrandConfig } from "./src/lib/branding.ts";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: {
    // The white-label brand, inlined at build time for app/global-error.tsx,
    // which replaces the root layout (and its <BrandingProvider>) when that
    // layout fails. See src/lib/build-time-branding.ts.
    MAIL_SERVER_BUILD_TIME_BRANDING: JSON.stringify(getBrandConfig()),
  },
  // The app-icon renderer reads the bundled default icon from disk at
  // request time (src/lib/pwa/app-icon.tsx); trace it into the function.
  outputFileTracingIncludes: {
    "/api/branding/app-icon/*": ["./public/media/icon.png"],
  },
  async headers() {
    return [
      {
        // The service worker must never be served stale: browsers check it
        // for updates on navigation, and a cached copy would delay them.
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      // Tools that request /favicon.ico blindly (without reading the page's
      // <link rel="icon">) should also get the admin-uploaded favicon.
      {
        source: "/favicon.ico",
        destination: "/api/branding/favicon",
      },
    ];
  },
};

export default nextConfig;
