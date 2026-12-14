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
