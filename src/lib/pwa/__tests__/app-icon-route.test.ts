import { describe, expect, it } from "bun:test";

const { GET } = await import("@/app/api/branding/app-icon/[size]/route");

describe("GET /api/branding/app-icon/{size}", () => {
  it("falls back to the bundled icon when no upload can be loaded", async () => {
    const res = await GET(
      new Request("http://localhost/api/branding/app-icon/96?variant=maskable&v=12")
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    const png = new Uint8Array(await res.arrayBuffer());
    const view = new DataView(png.buffer);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([96, 96]);
  });

  it("refuses sizes and variants it does not render", async () => {
    const badSize = await GET(
      new Request("http://localhost/api/branding/app-icon/1000")
    );
    expect(badSize.status).toBe(400);
    const badVariant = await GET(
      new Request("http://localhost/api/branding/app-icon/96?variant=round")
    );
    expect(badVariant.status).toBe(400);
  });
});
