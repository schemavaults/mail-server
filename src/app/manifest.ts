import "server-only";

import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import { BrandingAssetsRegistry } from "@/lib/mail-db";
import { getBrandConfig } from "@/lib/branding";
import { APP_ICON_SOURCE_KINDS } from "@/lib/pwa/app-icon-variants";
import { buildWebAppManifest, getPwaConfig } from "@/lib/pwa/web-app-manifest";

/**
 * The newest upload time of the app icon's possible sources (0 for none), so
 * the icon URLs change whenever the icon can have changed.
 */
async function loadAppIconVersion(): Promise<number> {
  try {
    await using dbh = ServerlessDatabase.getAsyncResource();
    const assets = await new BrandingAssetsRegistry(dbh).listAssetMetadata();
    return assets
      .filter((asset) => APP_ICON_SOURCE_KINDS.includes(asset.asset_kind))
      .reduce((latest, asset) => Math.max(latest, asset.updated_at), 0);
  } catch (e: unknown) {
    console.error("Failed to load the app icon version for the manifest: ", e);
    return 0;
  }
}

/**
 * The web app manifest (/manifest.webmanifest) that makes the app
 * installable, rendered per request so the brand and icon uploads apply
 * without a rebuild.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  await connection();
  return buildWebAppManifest(
    getPwaConfig(getBrandConfig().name),
    await loadAppIconVersion(),
  );
}
