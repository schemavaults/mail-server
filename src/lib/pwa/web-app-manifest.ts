import type { MetadataRoute } from "next";
import { appIconUrl } from "./app-icon-variants";

/** Colours used when the deployment configures none. */
export const DEFAULT_APP_THEME_COLOR = "#2563eb";
export const DEFAULT_APP_BACKGROUND_COLOR = "#ffffff";

/**
 * Where the installed app opens: the homepage, not /admin. Anyone can install
 * the app (a subscriber managing their subscription, say), and admins reach
 * the admin pages from the homepage's admin links or the header menu.
 */
export const PWA_START_URL = "/";

/**
 * What the installed app (PWA) looks like: names and colours, resolved from
 * the white-label brand and its `BRAND_APP_*` settings.
 */
export interface PwaConfig {
  /** Full name, e.g. "Acme Mail". */
  name: string;
  /** Name under the home-screen icon. */
  shortName: string;
  description: string;
  /** Title bar / status bar colour. */
  themeColor: string;
  /** Splash screen colour, and the backdrop of maskable and iOS icons. */
  backgroundColor: string;
}

type EnvSource = Readonly<Record<string, string | undefined>>;

function readEnv(env: EnvSource, name: string): string | null {
  const value = env[name]?.trim();
  return value ? value : null;
}

export function getPwaConfig(
  brandName: string,
  env: EnvSource = process.env,
): PwaConfig {
  const name = `${brandName} Mail`;
  return {
    name,
    shortName: name,
    description: `App for managing the sending of ${brandName}'s mail`,
    themeColor:
      readEnv(env, "BRAND_APP_THEME_COLOR") ??
      readEnv(env, "BRAND_PRIMARY_COLOR") ??
      DEFAULT_APP_THEME_COLOR,
    backgroundColor:
      readEnv(env, "BRAND_APP_BACKGROUND_COLOR") ??
      DEFAULT_APP_BACKGROUND_COLOR,
  };
}

/**
 * The web app manifest served at /manifest.webmanifest. Every icon is the
 * brand's app icon rendered by `/api/branding/app-icon/{size}`; `iconVersion`
 * (the newest upload time of the icon's sources, 0 for none) is part of each
 * icon URL so installed apps refresh their icon after a new upload.
 */
export function buildWebAppManifest(
  config: PwaConfig,
  iconVersion: number,
): MetadataRoute.Manifest {
  return {
    id: "/",
    name: config.name,
    short_name: config.shortName,
    description: config.description,
    start_url: PWA_START_URL,
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: config.backgroundColor,
    theme_color: config.themeColor,
    icons: [
      {
        src: appIconUrl("192", "any", iconVersion),
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: appIconUrl("512", "any", iconVersion),
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: appIconUrl("192", "maskable", iconVersion),
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: appIconUrl("512", "maskable", iconVersion),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
