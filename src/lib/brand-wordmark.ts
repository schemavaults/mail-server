import type { WordmarkProps } from "@schemavaults/ui";
import type { BrandConfig } from "@/lib/branding";

/**
 * The <Wordmark /> props for a white-label brand: the configured BRAND_NAME
 * as its text and, when BRAND_PRIMARY_COLOR and BRAND_SECONDARY_COLOR are
 * both set, those CSS colors as its [from, to] gradient. Without configured
 * colors the gradient is left out, so the component falls back to the
 * theme's default brand colors.
 *
 * The one place this mapping lives: <BrandWordmark /> and the error pages
 * (<BrandedErrorPage />, via ErrorPage's `wordmarkProps`) both use it.
 */
export function brandWordmarkProps(
  branding: Pick<BrandConfig, "name" | "wordmarkGradient">,
): Pick<WordmarkProps, "wordmarkText" | "gradientColors"> {
  return {
    wordmarkText: branding.name,
    ...(branding.wordmarkGradient
      ? { gradientColors: branding.wordmarkGradient }
      : {}),
  };
}
