import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { brandWordmarkProps } from "../brand-wordmark";
import {
  getBuildTimeBrandConfig,
  parseBuildTimeBrandConfig,
} from "../build-time-branding";
import { getBrandConfig, type BrandConfig } from "../branding";
import { errorDigestOf, serverErrorMessage } from "../error-page";

const ENV_KEYS = [
  "BRAND_NAME",
  "BRAND_PRIMARY_COLOR",
  "BRAND_SECONDARY_COLOR",
  "MAIL_SERVER_BUILD_TIME_BRANDING",
] as const;

const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    const value = process.env[key];
    if (value !== undefined) savedEnv[key] = value;
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    delete process.env[key];
    const value = savedEnv[key];
    if (value !== undefined) process.env[key] = value;
    delete savedEnv[key];
  }
});

function whiteLabel(): void {
  process.env.BRAND_NAME = "Acme";
  process.env.BRAND_PRIMARY_COLOR = "#ff6600";
  process.env.BRAND_SECONDARY_COLOR = "rgb(0, 51, 153)";
}

describe("brandWordmarkProps", () => {
  test("passes a white-label deployment's name and gradient colors", () => {
    whiteLabel();
    expect(brandWordmarkProps(getBrandConfig())).toEqual({
      wordmarkText: "Acme",
      gradientColors: ["#ff6600", "rgb(0, 51, 153)"],
    });
  });

  test("leaves the gradient to the theme when no colors are configured", () => {
    process.env.BRAND_NAME = "Acme";
    const props = brandWordmarkProps(getBrandConfig());
    expect(props).toEqual({ wordmarkText: "Acme" });
    expect("gradientColors" in props).toBe(false);
  });

  test("needs both colors for a gradient", () => {
    process.env.BRAND_PRIMARY_COLOR = "#ff6600";
    expect("gradientColors" in brandWordmarkProps(getBrandConfig())).toBe(
      false,
    );
  });
});

describe("error page messages", () => {
  test("reads the digest Next.js adds to server errors", () => {
    const error = Object.assign(new Error("hidden"), { digest: "123456789" });
    expect(errorDigestOf(error)).toBe("123456789");
    expect(serverErrorMessage(error)).toBe(
      "Something went wrong while loading this page. Error reference: 123456789",
    );
  });

  test.each([
    ["an Error without a digest", new Error("secret internals")],
    ["a thrown string", "oops"],
    ["null", null],
    ["an empty digest", Object.assign(new Error("x"), { digest: "" })],
    ["a non-string digest", { digest: 42 }],
  ])("has no reference for %s", (_label, error: unknown) => {
    expect(errorDigestOf(error)).toBeNull();
    expect(serverErrorMessage(error)).toBe(
      "Something went wrong while loading this page.",
    );
  });

  test("never shows the error's own message", () => {
    expect(serverErrorMessage(new Error("db password=hunter2"))).not.toContain(
      "hunter2",
    );
  });
});

describe("build-time branding", () => {
  test("round-trips a white-label brand config", () => {
    whiteLabel();
    const config: BrandConfig = getBrandConfig();
    expect(parseBuildTimeBrandConfig(JSON.stringify(config))).toEqual(config);
  });

  test.each([
    ["missing", undefined],
    ["empty", ""],
    ["not JSON", "{not json"],
    ["missing fields", JSON.stringify({ name: "Acme" })],
    [
      "an empty name",
      JSON.stringify({ ...getBrandConfig(), name: "" }),
    ],
    [
      "a one-color gradient",
      JSON.stringify({ ...getBrandConfig(), wordmarkGradient: ["#fff"] }),
    ],
  ])("rejects %s input", (_label, serialized: string | undefined) => {
    expect(parseBuildTimeBrandConfig(serialized)).toBeNull();
  });

  test("prefers the inlined brand over the runtime environment", () => {
    whiteLabel();
    const built = getBrandConfig();
    process.env.MAIL_SERVER_BUILD_TIME_BRANDING = JSON.stringify(built);
    process.env.BRAND_NAME = "Changed After Build";
    expect(getBuildTimeBrandConfig()).toEqual(built);
  });

  test("falls back to the environment when nothing was inlined", () => {
    whiteLabel();
    expect(getBuildTimeBrandConfig().name).toBe("Acme");
  });

  test("next.config.ts inlines the configured brand", async () => {
    whiteLabel();
    const { default: nextConfig } = await import("../../../next.config.ts");
    const inlined = nextConfig.env?.MAIL_SERVER_BUILD_TIME_BRANDING;
    const parsed = parseBuildTimeBrandConfig(inlined);
    expect(parsed).toEqual(getBrandConfig());
    expect(parsed && brandWordmarkProps(parsed)).toEqual({
      wordmarkText: "Acme",
      gradientColors: ["#ff6600", "rgb(0, 51, 153)"],
    });
  });
});
