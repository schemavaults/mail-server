import "server-only";

import { deflateSync } from "node:zlib";

/**
 * Turns an uploaded `.ico` file into a PNG the app-icon renderer can draw.
 * Image renderers (Satori/Resvg) cannot read ICO, and admins often upload
 * their favicon as one. The largest image inside the file is used: PNG
 * entries are returned as they are, uncompressed BMP entries (1, 4, 8, 24 or
 * 32 bits per pixel) are converted to PNG. Anything else yields null, and the
 * caller moves on to its next icon source.
 */

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Refuse to decode BMP entries larger than this on either side. */
const MAX_BMP_DIMENSION = 1024;

interface IcoEntry {
  width: number;
  height: number;
  bitCount: number;
  offset: number;
  length: number;
}

function startsWith(bytes: Uint8Array, prefix: Uint8Array, at = 0): boolean {
  if (bytes.byteLength < at + prefix.byteLength) return false;
  for (let i = 0; i < prefix.byteLength; i++) {
    if (bytes[at + i] !== prefix[i]) return false;
  }
  return true;
}

function readEntries(bytes: Uint8Array): IcoEntry[] | null {
  if (bytes.byteLength < 6) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reserved = view.getUint16(0, true);
  const type = view.getUint16(2, true);
  const count = view.getUint16(4, true);
  // Type 1 is an icon (2 would be a cursor).
  if (reserved !== 0 || type !== 1 || count === 0) return null;
  if (bytes.byteLength < 6 + count * 16) return null;

  const entries: IcoEntry[] = [];
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 16;
    const offset = view.getUint32(at + 12, true);
    const length = view.getUint32(at + 8, true);
    if (length === 0 || offset + length > bytes.byteLength) continue;
    entries.push({
      width: view.getUint8(at) || 256,
      height: view.getUint8(at + 1) || 256,
      bitCount: view.getUint16(at + 6, true),
      offset,
      length,
    });
  }
  return entries;
}

/**
 * The PNG of the largest image in an ICO file (ties go to the higher bit
 * depth), or null when the file is not an icon or none of its images can be
 * read.
 */
export function extractLargestIcoImageAsPng(
  bytes: Uint8Array,
): Uint8Array | null {
  const entries = readEntries(bytes);
  if (!entries || entries.length === 0) return null;

  const ranked = [...entries].sort(
    (a, b) => b.width * b.height - a.width * a.height || b.bitCount - a.bitCount,
  );
  for (const entry of ranked) {
    const data = bytes.subarray(entry.offset, entry.offset + entry.length);
    if (startsWith(data, PNG_SIGNATURE)) {
      return data.slice();
    }
    const rgba = decodeIcoBitmap(data);
    if (rgba) {
      return encodeRgbaPng(rgba.width, rgba.height, rgba.pixels);
    }
  }
  return null;
}

export interface RgbaImage {
  width: number;
  height: number;
  /** Row-major RGBA, top row first, 4 bytes per pixel. */
  pixels: Uint8Array;
}

/**
 * Decodes the BMP (DIB) image an ICO entry holds: a BITMAPINFOHEADER whose
 * height counts the colour rows and the 1-bit transparency (AND) mask, an
 * optional palette, the bottom-up colour rows, then the mask rows.
 */
export function decodeIcoBitmap(data: Uint8Array): RgbaImage | null {
  if (data.byteLength < 40) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const headerSize = view.getUint32(0, true);
  if (headerSize < 40 || headerSize > data.byteLength) return null;
  const width = view.getInt32(4, true);
  const doubledHeight = view.getInt32(8, true);
  const bitCount = view.getUint16(14, true);
  const compression = view.getUint32(16, true);
  const colorsUsed = view.getUint32(32, true);

  const height = Math.floor(Math.abs(doubledHeight) / 2);
  if (width <= 0 || height <= 0) return null;
  if (width > MAX_BMP_DIMENSION || height > MAX_BMP_DIMENSION) return null;
  // Only uncompressed (BI_RGB) bitmaps.
  if (compression !== 0) return null;
  if (![1, 4, 8, 24, 32].includes(bitCount)) return null;

  let cursor = headerSize;
  let palette: Uint8Array | null = null;
  if (bitCount <= 8) {
    const paletteSize = colorsUsed > 0 ? colorsUsed : 1 << bitCount;
    if (paletteSize > 256) return null;
    if (cursor + paletteSize * 4 > data.byteLength) return null;
    palette = data.subarray(cursor, cursor + paletteSize * 4);
    cursor += paletteSize * 4;
  }

  const colorRowBytes = Math.ceil((width * bitCount) / 32) * 4;
  const maskRowBytes = Math.ceil(width / 32) * 4;
  const colorStart = cursor;
  const maskStart = colorStart + colorRowBytes * height;
  if (maskStart > data.byteLength) return null;
  // Some encoders omit the mask of 32-bit images; treat it as all-opaque.
  const hasMask = maskStart + maskRowBytes * height <= data.byteLength;

  const pixels = new Uint8Array(width * height * 4);
  let anyAlpha = false;

  for (let y = 0; y < height; y++) {
    // BMP rows are stored bottom-up.
    const colorRow = colorStart + (height - 1 - y) * colorRowBytes;
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 4;
      if (bitCount === 32) {
        const at = colorRow + x * 4;
        pixels[out] = data[at + 2]!;
        pixels[out + 1] = data[at + 1]!;
        pixels[out + 2] = data[at]!;
        pixels[out + 3] = data[at + 3]!;
        if (data[at + 3] !== 0) anyAlpha = true;
      } else if (bitCount === 24) {
        const at = colorRow + x * 3;
        pixels[out] = data[at + 2]!;
        pixels[out + 1] = data[at + 1]!;
        pixels[out + 2] = data[at]!;
        pixels[out + 3] = 255;
      } else {
        const bitOffset = x * bitCount;
        const byte = data[colorRow + (bitOffset >> 3)]!;
        const shift = 8 - bitCount - (bitOffset & 7);
        const index = (byte >> shift) & ((1 << bitCount) - 1);
        const p = index * 4;
        if (!palette || p + 3 >= palette.byteLength) return null;
        pixels[out] = palette[p + 2]!;
        pixels[out + 1] = palette[p + 1]!;
        pixels[out + 2] = palette[p]!;
        pixels[out + 3] = 255;
      }
    }
  }

  // The AND mask makes pixels transparent, except in 32-bit images that
  // carry their own alpha channel (an all-zero alpha means they don't).
  const useMask = hasMask && !(bitCount === 32 && anyAlpha);
  if (bitCount === 32 && !anyAlpha && !hasMask) {
    for (let i = 3; i < pixels.byteLength; i += 4) pixels[i] = 255;
  }
  if (useMask) {
    for (let y = 0; y < height; y++) {
      const maskRow = maskStart + (height - 1 - y) * maskRowBytes;
      for (let x = 0; x < width; x++) {
        const transparent = (data[maskRow + (x >> 3)]! >> (7 - (x & 7))) & 1;
        pixels[(y * width + x) * 4 + 3] = transparent ? 0 : 255;
      }
    }
  }

  return { width, height, pixels };
}

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(chunks: readonly Uint8Array[]): number {
  let crc = 0xffffffff;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.byteLength; i++) {
      crc = CRC_TABLE[(crc ^ chunk[i]!) & 0xff]! ^ (crc >>> 8);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, body: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const chunk = new Uint8Array(12 + body.byteLength);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, body.byteLength);
  chunk.set(typeBytes, 4);
  chunk.set(body, 8);
  view.setUint32(8 + body.byteLength, crc32([typeBytes, body]));
  return chunk;
}

/** Encodes 8-bit RGBA pixels as a PNG (no filtering, zlib-deflated). */
export function encodeRgbaPng(
  width: number,
  height: number,
  pixels: Uint8Array,
): Uint8Array {
  if (pixels.byteLength !== width * height * 4) {
    throw new RangeError("Pixel buffer does not match the image size.");
  }
  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  // compression, filter and interlace methods stay 0

  const rowBytes = width * 4;
  const raw = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    // Filter type 0 (None) before each row.
    raw.set(pixels.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1);
  }
  const compressed = new Uint8Array(deflateSync(raw));

  const parts = [
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((sum, p) => sum + p.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.byteLength;
  }
  return png;
}
