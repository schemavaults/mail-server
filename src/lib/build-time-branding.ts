import { z } from "zod";
import { getBrandConfig, type BrandConfig } from "@/lib/branding";

/**
 * The white-label brand as it was configured when the app was built.
 *
 * app/global-error.tsx replaces the root layout when that layout fails, so
 * it cannot read the brand from <BrandingProvider>; and as a Client
 * Component it cannot read BRAND_* environment variables at runtime either
 * (they are not NEXT_PUBLIC_). next.config.ts therefore serializes
 * `getBrandConfig()` into its `env` option as
 * MAIL_SERVER_BUILD_TIME_BRANDING, which the bundler inlines wherever that
 * variable is read. Branding is already effectively build-time for every
 * statically prerendered page (the homepage, /auth/*, the 404 page), so
 * global-error matches them: rebuild after changing BRAND_* variables.
 *
 * Only public values belong in BrandConfig (it is also sent to every browser
 * through <BrandingProvider>), so inlining it into a client bundle is safe.
 */

const nullableUrlSchema = z.string().nullable();

const brandConfigSchema = z.object({
  name: z.string().min(1),
  url: z.string(),
  supportEmail: z.string(),
  wordmarkGradient: z.tuple([z.string().min(1), z.string().min(1)]).nullable(),
  githubUrl: nullableUrlSchema,
  twitterUrl: nullableUrlSchema,
  linkedinUrl: nullableUrlSchema,
  privacyPolicyUrl: nullableUrlSchema,
  termsUrl: nullableUrlSchema,
}) satisfies z.ZodType<BrandConfig>;

/**
 * Parses the serialized brand next.config.ts inlined; null when it is
 * missing or malformed.
 */
export function parseBuildTimeBrandConfig(
  serialized: string | undefined,
): BrandConfig | null {
  if (!serialized) {
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return null;
  }
  const parsed = brandConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * The brand inlined at build time. Falls back to `getBrandConfig()` only
 * where nothing was inlined (code not built by Next.js, e.g. unit tests).
 */
export function getBuildTimeBrandConfig(): BrandConfig {
  return (
    parseBuildTimeBrandConfig(
      // Keep this a literal `process.env.NAME` member access: the bundler
      // replaces exactly that expression with the value from next.config.ts.
      process.env.MAIL_SERVER_BUILD_TIME_BRANDING,
    ) ?? getBrandConfig()
  );
}
