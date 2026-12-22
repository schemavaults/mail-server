import "server-only";

import { publicAccess } from "@schemavaults/openapi-operations";
import { z } from "@/lib/zod-openapi";
import { defineOperation } from "@/lib/api/define-operation";
import { internalError } from "@/lib/api/errors";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import { BrandingAssetsRegistry } from "@/lib/mail-db";
import type { BrandingAsset } from "@/lib/mail-db/branding-assets-table";
import { getBrandConfig } from "@/lib/branding";
import {
  loadDefaultAppIcon,
  renderAppIconPng,
  toRenderableIconImage,
  type AppIconSourceImage,
} from "@/lib/pwa/app-icon";
import {
  APP_ICON_SIZES,
  APP_ICON_SOURCE_KINDS,
  APP_ICON_VARIANTS,
} from "@/lib/pwa/app-icon-variants";
import { getPwaConfig } from "@/lib/pwa/web-app-manifest";

const ICON_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=86400";

/** The uploaded candidates, in order of preference. */
async function loadUploadedIconSources(): Promise<BrandingAsset[]> {
  try {
    await using dbh = ServerlessDatabase.getAsyncResource();
    const assets = await new BrandingAssetsRegistry(dbh).getAssets(
      APP_ICON_SOURCE_KINDS,
    );
    return APP_ICON_SOURCE_KINDS.flatMap((kind) =>
      assets.filter((asset) => asset.asset_kind === kind),
    );
  } catch (e: unknown) {
    console.error("Failed to load the app icon's branding assets: ", e);
    return [];
  }
}

/**
 * Public operation rendering the installed app's icon (web app manifest,
 * iOS home screen, notifications) from the deployment's branding uploads.
 */
export const getAppIcon = defineOperation({
  method: "get",
  path: "/api/branding/app-icon/{size}",
  operationId: "getAppIcon",
  tags: [OPENAPI_TAGS.branding],
  summary: "Render the app icon",
  description:
    "A square PNG app icon of the requested size, drawn from the uploaded app icon, else the uploaded logo, else the uploaded favicon (ICO files included), else the bundled default icon. `variant=maskable` keeps the image inside the safe zone of adaptive (Android) icons and `variant=touch` adds a margin for iOS home screens; both draw it on the app background colour (`BRAND_APP_BACKGROUND_COLOR`).",
  auth: publicAccess(),
  request: {
    params: z.object({
      size: z.enum(APP_ICON_SIZES).openapi({
        description: "Side of the square icon, in pixels.",
        example: "192",
      }),
    }),
    query: z.object({
      variant: z.enum(APP_ICON_VARIANTS).default("any").openapi({
        description:
          "`any` (transparent background), `maskable` (Android adaptive icons) or `touch` (iOS home screens). Default `any`.",
      }),
      v: z.string().max(32).optional().openapi({
        description:
          "Ignored; a version that changes the URL when the icon changes, to bypass caches.",
      }),
    }),
  },
  responses: {
    200: {
      description: "The rendered PNG icon.",
      contentType: "image/png",
      schema: z.string().openapi({ format: "binary" }),
    },
    500: {
      description: "Not even the bundled default icon could be rendered.",
    },
  },
  handler: async (ctx) => {
    const size = Number.parseInt(ctx.params.size, 10);
    const { variant } = ctx.query;
    const { backgroundColor } = getPwaConfig(getBrandConfig().name);

    async function render(image: AppIconSourceImage): Promise<Uint8Array> {
      return renderAppIconPng({ image, size, variant, backgroundColor });
    }

    let png: Uint8Array | null = null;
    for (const asset of await loadUploadedIconSources()) {
      const image = toRenderableIconImage(
        asset.content_type,
        new Uint8Array(Buffer.from(asset.data_base64, "base64")),
      );
      if (!image) continue;
      try {
        png = await render(image);
        break;
      } catch (e: unknown) {
        console.warn(
          `The uploaded ${asset.asset_kind} could not be drawn as the app icon; trying the next source.`,
          e,
        );
      }
    }

    if (!png) {
      try {
        png = await render(await loadDefaultAppIcon());
      } catch (e: unknown) {
        console.error("Failed to render the default app icon: ", e);
        throw internalError("Failed to render the app icon!");
      }
    }

    return new Response(png.slice().buffer as ArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(png.byteLength),
        "Cache-Control": ICON_CACHE_CONTROL,
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
});
