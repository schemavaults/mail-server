import "server-only";
import "@schemavaults/theme/globals.css";
import { type ReactNode } from "react";
import { Inter } from "next/font/google";
import type { Metadata, Viewport } from "next";
import { ClientAppLogicProviders } from "./client-app-logic-providers";
import { ClientAppVisualsProvider } from "./client-app-visuals-provider";
import {
  getAppEnvironment,
  type ApiServerId,
  type SchemaVaultsAppEnvironment,
} from "@schemavaults/app-definitions";
import { getSchemaVaultsAuthServerUrl } from "@schemavaults/auth-server-sdk";
import { getAppId } from "@/lib/getAppId";
import { getBrandConfig, type BrandConfig } from "@/lib/branding";
import { appIconUrl } from "@/lib/pwa/app-icon-variants";
import { getPwaConfig, type PwaConfig } from "@/lib/pwa/web-app-manifest";
import { ServiceWorkerRegistration } from "@/components/Pwa/ServiceWorkerRegistration";

const inter = Inter({ subsets: ["latin"] });

const branding: BrandConfig = getBrandConfig();
const pwa: PwaConfig = getPwaConfig(branding.name);

export const metadata: Metadata = {
  title: pwa.name,
  description: pwa.description,
  applicationName: pwa.name,
  icons: {
    // Served from the branding assets API so an admin-uploaded favicon takes
    // effect without a redeploy; falls back to the bundled default icon.
    icon: "/api/branding/favicon",
    // The iOS home-screen icon, rendered from the branding uploads (the
    // manifest at /manifest.webmanifest names the other platforms' icons).
    apple: { url: appIconUrl("180", "touch"), sizes: "180x180" },
  },
  // Installed to an iOS home screen, open as a standalone app (which is
  // also what lets iOS deliver web push notifications).
  appleWebApp: {
    capable: true,
    title: pwa.shortName,
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: pwa.themeColor,
};

const environment: SchemaVaultsAppEnvironment = getAppEnvironment();
const app_id: ApiServerId = getAppId();

/** GLOBAL LAYOUT */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className="w-screen flex flex-col min-h-dvh h-full overscroll-none"
      suppressHydrationWarning
    >
      <body
        className={`${inter.className} w-screen flex flex-col grow min-h-full h-full`}
      >
        <ClientAppLogicProviders
          environment={environment}
          app_id={app_id}
          auth_server_url={getSchemaVaultsAuthServerUrl()}
          branding={branding}
        >
          <ClientAppVisualsProvider>{children}</ClientAppVisualsProvider>
          <ServiceWorkerRegistration />
        </ClientAppLogicProviders>
      </body>
    </html>
  );
}
