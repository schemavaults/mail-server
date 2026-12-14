import type { Metadata } from "next";
import type { ReactElement } from "react";
import { BrandedErrorPage } from "@/components/BrandedErrorPage";
import { getBrandConfig } from "@/lib/branding";
import { NOT_FOUND_MESSAGE } from "@/lib/error-page";

export const metadata: Metadata = {
  title: `Page not found | ${getBrandConfig().name} Mail`,
};

/**
 * The branded 404 page: unmatched URLs and `notFound()` calls anywhere in
 * the app. Renders inside the root layout, so <BrandedErrorPage /> gets the
 * brand from its <BrandingProvider>.
 */
export default function NotFound(): ReactElement {
  return <BrandedErrorPage status={404} message={NOT_FOUND_MESSAGE} />;
}
