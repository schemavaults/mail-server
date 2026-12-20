// Personal unsubscribe links carried by every mailing-list email.
//
// Each email to a list member gets a fresh random token (32 bytes,
// base64url) that maps to exactly one address on exactly one list
// (MAILING_LIST_UNSUBSCRIBE_TOKENS stores only its SHA-256, like
// confirmation tokens). Tokens never expire, so a link keeps working long
// after the 60 days CASL requires.
//
// - The footer links to the public page /mailing-lists/unsubscribe?token=…,
//   whose GET only shows a button: link scanners that open the link do not
//   unsubscribe anyone. The button POSTs to the one-click endpoint.
// - The List-Unsubscribe header points mail clients at the same endpoint,
//   POST /api/mailing-lists/unsubscribe/one-click?token=…, which they call
//   with `List-Unsubscribe=One-Click` (RFC 8058).
//
// Dependency-free, so unit tests and client components can use it.

/** Path of the public unsubscribe page (GET shows a confirm button). */
export const UNSUBSCRIBE_PAGE_PATH = "/mailing-lists/unsubscribe";

/** Path of the endpoint that unsubscribes on POST (RFC 8058 one-click). */
export const ONE_CLICK_UNSUBSCRIBE_PATH =
  "/api/mailing-lists/unsubscribe/one-click";

/**
 * An unsubscribe token as issued: 32 random bytes in unpadded base64url
 * (43 characters). Anything else cannot be a token, so it is refused before
 * any database lookup.
 */
export const UNSUBSCRIBE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isWellFormedUnsubscribeToken(token: unknown): token is string {
  return typeof token === "string" && UNSUBSCRIBE_TOKEN_PATTERN.test(token);
}

function withToken(baseUrl: string, path: string, token: string): string {
  const url = new URL(path, baseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

/** The footer's link: the page that asks before unsubscribing. */
export function unsubscribePageUrl(baseUrl: string, token: string): string {
  return withToken(baseUrl, UNSUBSCRIBE_PAGE_PATH, token);
}

/** The List-Unsubscribe target: unsubscribes on POST. */
export function oneClickUnsubscribeUrl(baseUrl: string, token: string): string {
  return withToken(baseUrl, ONE_CLICK_UNSUBSCRIBE_PATH, token);
}

/**
 * The RFC 2369 / RFC 8058 headers for one message: an https one-click
 * target only. No mailto: target is offered, because this server has no
 * mailbox that processes unsubscribe requests automatically.
 */
export function listUnsubscribeHeaders(
  oneClickUrl: string,
): Record<string, string> {
  return {
    "List-Unsubscribe": `<${oneClickUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
