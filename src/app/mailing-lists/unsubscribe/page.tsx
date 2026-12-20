import type { ReactElement } from "react";
import UnsubscribeClient from "./UnsubscribeClient";

interface UnsubscribePageProps {
  searchParams: Promise<{
    token?: string | string[];
  }>;
}

function firstParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return typeof value === "string" ? value : null;
}

/**
 * The page every mailing-list email's footer links to. Opening it (GET)
 * changes nothing, so mail scanners that follow links never unsubscribe
 * anyone; the button POSTs the token to
 * /api/mailing-lists/unsubscribe/one-click, which unsubscribes at once.
 */
export default async function UnsubscribePage(
  props: UnsubscribePageProps,
): Promise<ReactElement> {
  const searchParams = await props.searchParams;
  return <UnsubscribeClient token={firstParam(searchParams.token)} />;
}
