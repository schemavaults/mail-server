"use client";

import "@schemavaults/theme/globals.css";
import { useEffect, type ReactElement } from "react";
import { Inter } from "next/font/google";
import { BrightnessThemeProvider } from "@schemavaults/ui";
import { BrandedErrorPage } from "@/components/BrandedErrorPage";
import { BrandingProvider } from "@/contexts/BrandingContext";
import { getBuildTimeBrandConfig } from "@/lib/build-time-branding";
import { serverErrorMessage } from "@/lib/error-page";

const inter = Inter({ subsets: ["latin"] });

// The root layout (and with it <BrandingProvider>) is what failed, so the
// brand comes from the build instead; see src/lib/build-time-branding.ts.
const branding = getBuildTimeBrandConfig();

export interface GlobalErrorProps {
  /** The thrown value: an Error for server errors, anything for client ones. */
  error: unknown;
  /** Re-fetches and re-renders the app from the root layout down. */
  retry: () => void;
}

/**
 * The branded 500 page for errors in the root layout or the providers it
 * renders around every page (app/error.tsx cannot catch those). It replaces
 * the root layout, so it renders its own document with the same global
 * styles, font and theme handling.
 */
export default function GlobalError({
  error,
  retry,
}: GlobalErrorProps): ReactElement {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html
      lang="en"
      className="w-screen flex flex-col min-h-dvh h-full overscroll-none"
      suppressHydrationWarning
    >
      <body
        className={`${inter.className} w-screen flex flex-col grow min-h-full h-full`}
      >
        {/* No `metadata` export in global-error: React hoists these into <head>. */}
        <title>{`Error | ${branding.name} Mail`}</title>
        <link rel="icon" href="/api/branding/favicon" />
        <BrightnessThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
        >
          <BrandingProvider branding={branding}>
            <BrandedErrorPage
              status={500}
              message={serverErrorMessage(error)}
              retry={retry}
              reloadOnHomeLink
            />
          </BrandingProvider>
        </BrightnessThemeProvider>
      </body>
    </html>
  );
}
