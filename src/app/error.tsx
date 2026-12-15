"use client";

import { useEffect, type ReactElement } from "react";
import { BrandedErrorPage } from "@/components/BrandedErrorPage";
import { serverErrorMessage } from "@/lib/error-page";

export interface AppErrorProps {
  /** The thrown value: an Error for server errors, anything for client ones. */
  error: unknown;
  /** Re-fetches and re-renders the failed segment. */
  retry: () => void;
}

/**
 * The branded 500 page for errors thrown while rendering any page (or nested
 * layout). It renders inside the root layout, so the brand comes from its
 * <BrandingProvider>; errors in the root layout itself are caught by
 * app/global-error.tsx instead.
 */
export default function AppError({ error, retry }: AppErrorProps): ReactElement {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <BrandedErrorPage
      status={500}
      message={serverErrorMessage(error)}
      retry={retry}
    />
  );
}
