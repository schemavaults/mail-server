import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { BrandingAssetContentType } from "@/lib/mail-db/branding-assets-table";
import { extractLargestIcoImageAsPng } from "./ico";
import {
  APP_ICON_CONTENT_SCALE,
  type AppIconVariant,
} from "./app-icon-variants";

/** The bundled default, relative to the project root (traced into builds). */
export const DEFAULT_APP_ICON_PATH = "public/media/icon.png";

/** Image types the renderer (Satori + Resvg) can draw. */
type RenderableContentType =
  | "image/png"
  | "image/jpeg"
  | "image/webp"
  | "image/svg+xml";

export interface AppIconSourceImage {
  content_type: RenderableContentType;
  bytes: Uint8Array;
}

/**
 * An uploaded asset as an image the renderer can draw: ICO files are
 * converted to PNG (their largest image), other accepted types pass as they
 * are. Null when an ICO file holds nothing readable.
 */
export function toRenderableIconImage(
  content_type: BrandingAssetContentType,
  bytes: Uint8Array,
): AppIconSourceImage | null {
  switch (content_type) {
    case "image/png":
    case "image/jpeg":
    case "image/webp":
    case "image/svg+xml":
      return { content_type, bytes };
    case "image/x-icon":
    case "image/vnd.microsoft.icon": {
      const png = extractLargestIcoImageAsPng(bytes);
      return png ? { content_type: "image/png", bytes: png } : null;
    }
  }
}

let defaultIcon: Promise<AppIconSourceImage> | null = null;

/** The bundled default app icon (read once per process). */
export function loadDefaultAppIcon(): Promise<AppIconSourceImage> {
  if (!defaultIcon) {
    defaultIcon = readFile(join(process.cwd(), DEFAULT_APP_ICON_PATH)).then(
      (buffer) => ({
        content_type: "image/png" as const,
        bytes: new Uint8Array(buffer),
      }),
    );
    // Don't cache a failed read.
    defaultIcon.catch(() => {
      defaultIcon = null;
    });
  }
  return defaultIcon;
}

export interface RenderAppIconOptions {
  image: AppIconSourceImage;
  /** Side of the square icon, in pixels. */
  size: number;
  variant: AppIconVariant;
  /** Backdrop of the `maskable` and `touch` variants (any CSS colour). */
  backgroundColor: string;
}

/**
 * Renders the square PNG app icon: the source image scaled to fit (never
 * cropped) and centred, on a transparent background (`any`) or the app
 * background colour (`maskable`, `touch`). The PNG is rendered completely
 * before this resolves, so a source the renderer cannot read rejects here
 * (and the caller can fall back) rather than in the middle of a response.
 */
export async function renderAppIconPng({
  image,
  size,
  variant,
  backgroundColor,
}: RenderAppIconOptions): Promise<Uint8Array> {
  const content = Math.max(1, Math.round(size * APP_ICON_CONTENT_SCALE[variant]));
  const src = `data:${image.content_type};base64,${Buffer.from(image.bytes).toString("base64")}`;

  const response = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: variant === "any" ? "transparent" : backgroundColor,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered by
            Satori into a PNG, not by the browser */}
        <img
          src={src}
          alt=""
          width={content}
          height={content}
          style={{ width: content, height: content, objectFit: "contain" }}
        />
      </div>
    ),
    { width: size, height: size },
  );
  const png = new Uint8Array(await response.arrayBuffer());
  if (png.byteLength === 0) {
    throw new Error("The app icon rendered to an empty image.");
  }
  return png;
}
