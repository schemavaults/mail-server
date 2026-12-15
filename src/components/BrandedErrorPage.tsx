"use client";

import { useBranding } from "@/contexts/BrandingContext";
import { brandWordmarkProps } from "@/lib/brand-wordmark";
import { Button, ErrorPage } from "@schemavaults/ui";
import { House } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactElement } from "react";

export interface BrandedErrorPageProps {
  /** HTTP-style status shown before the message, e.g. `404: ...`. */
  status: 404 | 500;
  message: string;
  /**
   * Re-renders what failed (the error boundary's `retry`); shown as a
   * "Try again" button when given.
   */
  retry?: () => void;
  /**
   * Leave through a full document load instead of a client-side navigation.
   * For app/global-error.tsx, which only renders when the root layout itself
   * failed, so a client navigation would reuse the broken app shell.
   */
  reloadOnHomeLink?: boolean;
}

/**
 * @schemavaults/ui's <ErrorPage /> in the deployment's white-label brand: the
 * heading shows the uploaded logo and the BRAND_NAME wordmark in the
 * BRAND_PRIMARY_COLOR -> BRAND_SECONDARY_COLOR gradient (see
 * `brandWordmarkProps`). Reads the brand from <BrandingProvider>, so it works
 * anywhere under the root layout; app/global-error.tsx, which replaces the
 * root layout, mounts its own provider with the brand inlined at build time.
 */
export function BrandedErrorPage({
  status,
  message,
  retry,
  reloadOnHomeLink = false,
}: BrandedErrorPageProps): ReactElement {
  const branding = useBranding();

  const homeLinkContent = (
    <>
      <House size={16} /> Go to homepage
    </>
  );

  return (
    <ErrorPage
      error={status}
      message={message}
      wordmarkProps={brandWordmarkProps(branding)}
      logo={
        // Empty alt: the logo sits inside the heading next to the wordmark,
        // which already names the brand.
        <Image
          src="/api/branding/logo"
          alt=""
          width={32}
          height={32}
          unoptimized
        />
      }
      {...(retry ? { reset: retry, resetButtonLabel: "Try again" } : {})}
      additionalButtons={[
        <Button
          key="home"
          asChild
          variant={retry ? "outline" : "default"}
          className="flex flex-row gap-2"
        >
          {reloadOnHomeLink ? (
            <a href="/">{homeLinkContent}</a>
          ) : (
            <Link href="/">{homeLinkContent}</Link>
          )}
        </Button>,
      ]}
    />
  );
}

export default BrandedErrorPage;
