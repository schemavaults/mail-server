/**
 * Sources, sizes and variants of the rendered app icon served at
 * `/api/branding/app-icon/{size}` (client-safe; no server imports).
 */

import type { BrandingAssetKind } from "@/lib/mail-db/branding-assets-table";

/**
 * Uploaded branding assets the app icon is drawn from, in order of
 * preference: a dedicated app icon, else the logo, else the favicon. With none
 * uploaded (or none readable), the bundled default icon is used.
 */
export const APP_ICON_SOURCE_KINDS: readonly BrandingAssetKind[] = [
  "app_icon",
  "logo",
  "favicon",
];

/** Pixel sizes the app-icon endpoint renders (square). */
export const APP_ICON_SIZES = [
  "48",
  "72",
  "96",
  "128",
  "144",
  "152",
  "167",
  "180",
  "192",
  "256",
  "384",
  "512",
] as const;

export type AppIconSize = (typeof APP_ICON_SIZES)[number];

/**
 * - `any`: the brand image filling the square on a transparent background.
 * - `maskable`: on the app background colour, inside the central safe zone
 *   that launchers never crop (Android adaptive icons).
 * - `touch`: on the app background colour with a small margin, for iOS home
 *   screens (`apple-touch-icon`), which draw transparency as black.
 */
export const APP_ICON_VARIANTS = ["any", "maskable", "touch"] as const;

export type AppIconVariant = (typeof APP_ICON_VARIANTS)[number];

/** Share of the icon's side the brand image may cover, per variant. */
export const APP_ICON_CONTENT_SCALE: Record<AppIconVariant, number> = {
  any: 1,
  maskable: 0.6,
  touch: 0.8,
};

/**
 * The app icon's URL. `version` (e.g. the newest upload time of the icon's
 * sources) changes the URL whenever the image does, so browsers and installed
 * apps pick up a new upload instead of their cached copy.
 */
export function appIconUrl(
  size: AppIconSize,
  variant: AppIconVariant = "any",
  version?: number | null,
): string {
  const params = new URLSearchParams();
  if (variant !== "any") params.set("variant", variant);
  if (typeof version === "number" && version > 0) {
    params.set("v", String(version));
  }
  const query = params.toString();
  return `/api/branding/app-icon/${size}${query ? `?${query}` : ""}`;
}
