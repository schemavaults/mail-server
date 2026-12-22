import { describe, expect, it } from "bun:test";
import { inflateSync } from "node:zlib";
import {
  decodeIcoBitmap,
  encodeRgbaPng,
  extractLargestIcoImageAsPng,
} from "../ico";
import {
  loadDefaultAppIcon,
  renderAppIconPng,
  toRenderableIconImage,
} from "../app-icon";
import { appIconUrl } from "../app-icon-variants";
import {
  buildWebAppManifest,
  DEFAULT_APP_BACKGROUND_COLOR,
  DEFAULT_APP_THEME_COLOR,
  getPwaConfig,
  PWA_START_URL,
} from "../web-app-manifest";

/** Minimal PNG reader for 8-bit RGBA, unfiltered images (what we encode). */
function readPng(png: Uint8Array): {
  width: number;
  height: number;
  pixels: Uint8Array;
} {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Uint8Array[] = [];
  while (offset < png.byteLength) {
    const length = view.getUint32(offset);
    const type = new TextDecoder().decode(png.subarray(offset + 4, offset + 8));
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = new DataView(body.buffer, body.byteOffset).getUint32(0);
      height = new DataView(body.buffer, body.byteOffset).getUint32(4);
    }
    if (type === "IDAT") idat.push(body);
    offset += 12 + length;
  }
  const raw = new Uint8Array(
    inflateSync(Buffer.concat(idat.map((chunk) => Buffer.from(chunk)))),
  );
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    expect(raw[y * (width * 4 + 1)]).toBe(0);
    pixels.set(
      raw.subarray(y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1)),
      y * width * 4,
    );
  }
  return { width, height, pixels };
}

function pngSize(png: Uint8Array): { width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/**
 * Builds an ICO file from entries: each either PNG bytes or a BMP (DIB)
 * image built by {@link bmp}.
 */
function ico(
  entries: { width: number; height: number; bitCount: number; data: Uint8Array }[],
): Uint8Array {
  const headerBytes = 6 + entries.length * 16;
  const total =
    headerBytes + entries.reduce((sum, entry) => sum + entry.data.byteLength, 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, entries.length, true);
  let offset = headerBytes;
  entries.forEach((entry, i) => {
    const at = 6 + i * 16;
    out[at] = entry.width >= 256 ? 0 : entry.width;
    out[at + 1] = entry.height >= 256 ? 0 : entry.height;
    view.setUint16(at + 4, 1, true);
    view.setUint16(at + 6, entry.bitCount, true);
    view.setUint32(at + 8, entry.data.byteLength, true);
    view.setUint32(at + 12, offset, true);
    out.set(entry.data, offset);
    offset += entry.data.byteLength;
  });
  return out;
}

/**
 * A BMP (DIB) icon image: `pixel(x, y)` gives [r, g, b, a] with y = 0 at the
 * top; `masked(x, y)` marks AND-mask transparency.
 */
function bmp(
  width: number,
  height: number,
  bitCount: 24 | 32,
  pixel: (x: number, y: number) => [number, number, number, number],
  masked: (x: number, y: number) => boolean = () => false,
): Uint8Array {
  const colorRowBytes = Math.ceil((width * bitCount) / 32) * 4;
  const maskRowBytes = Math.ceil(width / 32) * 4;
  const data = new Uint8Array(40 + (colorRowBytes + maskRowBytes) * height);
  const view = new DataView(data.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, width, true);
  view.setInt32(8, height * 2, true);
  view.setUint16(12, 1, true);
  view.setUint16(14, bitCount, true);
  const maskStart = 40 + colorRowBytes * height;
  for (let y = 0; y < height; y++) {
    const row = 40 + (height - 1 - y) * colorRowBytes;
    const maskRow = maskStart + (height - 1 - y) * maskRowBytes;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y);
      const at = row + x * (bitCount / 8);
      data[at] = b;
      data[at + 1] = g;
      data[at + 2] = r;
      if (bitCount === 32) data[at + 3] = a;
      if (masked(x, y)) data[maskRow + (x >> 3)]! |= 0x80 >> (x & 7);
    }
  }
  return data;
}

describe("encodeRgbaPng", () => {
  it("encodes pixels a PNG reader gets back unchanged", () => {
    const pixels = new Uint8Array(3 * 2 * 4).map((_, i) => (i * 37) % 256);
    const decoded = readPng(encodeRgbaPng(3, 2, pixels));
    expect(decoded.width).toBe(3);
    expect(decoded.height).toBe(2);
    expect([...decoded.pixels]).toEqual([...pixels]);
  });

  it("refuses a pixel buffer of the wrong size", () => {
    expect(() => encodeRgbaPng(2, 2, new Uint8Array(4))).toThrow(RangeError);
  });
});

describe("ICO conversion", () => {
  it("returns the largest embedded PNG as it is", () => {
    const small = encodeRgbaPng(16, 16, new Uint8Array(16 * 16 * 4));
    const large = encodeRgbaPng(64, 64, new Uint8Array(64 * 64 * 4).fill(200));
    const file = ico([
      { width: 16, height: 16, bitCount: 32, data: small },
      { width: 64, height: 64, bitCount: 32, data: large },
    ]);
    expect([...extractLargestIcoImageAsPng(file)!]).toEqual([...large]);
  });

  it("decodes a 32-bit bitmap with its alpha channel, top row first", () => {
    const data = bmp(2, 2, 32, (x, y) =>
      y === 0 ? [255, 0, 0, x === 0 ? 255 : 128] : [0, 0, 255, 255],
    );
    const image = decodeIcoBitmap(data)!;
    expect(image.width).toBe(2);
    expect(image.height).toBe(2);
    expect([...image.pixels]).toEqual([
      255, 0, 0, 255, 255, 0, 0, 128, 0, 0, 255, 255, 0, 0, 255, 255,
    ]);
  });

  it("uses the AND mask for transparency when a bitmap has no alpha", () => {
    const data = bmp(
      2,
      1,
      24,
      () => [10, 20, 30, 0],
      (x) => x === 1,
    );
    const image = decodeIcoBitmap(data)!;
    expect([...image.pixels]).toEqual([10, 20, 30, 255, 10, 20, 30, 0]);
  });

  it("converts the largest bitmap entry to PNG", () => {
    const file = ico([
      {
        width: 1,
        height: 1,
        bitCount: 32,
        data: bmp(1, 1, 32, () => [1, 2, 3, 255]),
      },
      {
        width: 4,
        height: 4,
        bitCount: 32,
        data: bmp(4, 4, 32, () => [9, 8, 7, 255]),
      },
    ]);
    const png = extractLargestIcoImageAsPng(file)!;
    const decoded = readPng(png);
    expect(decoded.width).toBe(4);
    expect([...decoded.pixels.subarray(0, 4)]).toEqual([9, 8, 7, 255]);
  });

  it("returns null for files that are not readable icons", () => {
    expect(extractLargestIcoImageAsPng(new Uint8Array([1, 2, 3]))).toBeNull();
    const notAnIcon = ico([
      { width: 1, height: 1, bitCount: 32, data: bmp(1, 1, 32, () => [0, 0, 0, 0]) },
    ]);
    notAnIcon[2] = 2; // a cursor, not an icon
    expect(extractLargestIcoImageAsPng(notAnIcon)).toBeNull();
    // A compressed (non-BI_RGB) bitmap is skipped.
    const compressed = bmp(1, 1, 32, () => [0, 0, 0, 0]);
    new DataView(compressed.buffer).setUint32(16, 3, true);
    expect(
      extractLargestIcoImageAsPng(
        ico([{ width: 1, height: 1, bitCount: 32, data: compressed }]),
      ),
    ).toBeNull();
  });

  it("turns an uploaded ICO into a PNG source and passes other types through", () => {
    const file = ico([
      { width: 2, height: 2, bitCount: 32, data: bmp(2, 2, 32, () => [1, 1, 1, 255]) },
    ]);
    expect(toRenderableIconImage("image/x-icon", file)?.content_type).toBe(
      "image/png",
    );
    expect(
      toRenderableIconImage("image/vnd.microsoft.icon", new Uint8Array([0])),
    ).toBeNull();
    const svg = new TextEncoder().encode("<svg/>");
    expect(toRenderableIconImage("image/svg+xml", svg)).toEqual({
      content_type: "image/svg+xml",
      bytes: svg,
    });
  });
});

describe("renderAppIconPng", () => {
  it("renders the bundled default icon at the requested size", async () => {
    const image = await loadDefaultAppIcon();
    for (const variant of ["any", "maskable", "touch"] as const) {
      const png = await renderAppIconPng({
        image,
        size: 96,
        variant,
        backgroundColor: "#ffffff",
      });
      expect(pngSize(png)).toEqual({ width: 96, height: 96 });
    }
  });

  it("renders an icon converted from ICO", async () => {
    const file = ico([
      { width: 8, height: 8, bitCount: 32, data: bmp(8, 8, 32, () => [200, 10, 10, 255]) },
    ]);
    const png = await renderAppIconPng({
      image: toRenderableIconImage("image/x-icon", file)!,
      size: 48,
      variant: "touch",
      backgroundColor: "#000000",
    });
    expect(pngSize(png)).toEqual({ width: 48, height: 48 });
  });

  it("rejects an image it cannot read, so callers can fall back", async () => {
    await expect(
      renderAppIconPng({
        image: { content_type: "image/png", bytes: new Uint8Array([1, 2, 3]) },
        size: 48,
        variant: "any",
        backgroundColor: "#ffffff",
      }),
    ).rejects.toThrow();
  });
});

describe("web app manifest", () => {
  it("names the app after the brand and uses the configured colours", () => {
    expect(getPwaConfig("Acme", {})).toEqual({
      name: "Acme Mail",
      shortName: "Acme Mail",
      description: "App for managing the sending of Acme's mail",
      themeColor: DEFAULT_APP_THEME_COLOR,
      backgroundColor: DEFAULT_APP_BACKGROUND_COLOR,
    });
    expect(
      getPwaConfig("Acme", { BRAND_PRIMARY_COLOR: "#111111" }).themeColor,
    ).toBe("#111111");
    const config = getPwaConfig("Acme", {
      BRAND_PRIMARY_COLOR: "#111111",
      BRAND_APP_THEME_COLOR: " #222222 ",
      BRAND_APP_BACKGROUND_COLOR: "#333333",
    });
    expect(config.themeColor).toBe("#222222");
    expect(config.backgroundColor).toBe("#333333");
  });

  it("points every icon at the rendered app icon, versioned", () => {
    const manifest = buildWebAppManifest(getPwaConfig("Acme", {}), 1234);
    expect(manifest.start_url).toBe(PWA_START_URL);
    expect(PWA_START_URL).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons).toContainEqual({
      src: "/api/branding/app-icon/512?variant=maskable&v=1234",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    });
    expect(manifest.icons).toContainEqual({
      src: "/api/branding/app-icon/192?v=1234",
      sizes: "192x192",
      type: "image/png",
      purpose: "any",
    });
  });

  it("omits the version when there is none", () => {
    expect(appIconUrl("192")).toBe("/api/branding/app-icon/192");
    expect(appIconUrl("180", "touch", 0)).toBe(
      "/api/branding/app-icon/180?variant=touch",
    );
  });
});
