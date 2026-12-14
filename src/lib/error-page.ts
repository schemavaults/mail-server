/**
 * Copy for the branded 404 / 500 pages (app/not-found.tsx, app/error.tsx,
 * app/global-error.tsx). Client-safe: error boundaries are Client Components.
 */

export const NOT_FOUND_MESSAGE = "This page could not be found.";

const SERVER_ERROR_MESSAGE = "Something went wrong while loading this page.";

/**
 * The `digest` Next.js attaches to errors thrown while rendering on the
 * server: a hash identifying the matching entry in the server logs. In
 * production that is all an error boundary learns about a server error (its
 * message is replaced with a generic one, so details never leak). Null for
 * values thrown in the browser, which carry no digest and may not even be
 * Error instances.
 */
export function errorDigestOf(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("digest" in error)) {
    return null;
  }
  const digest = error.digest;
  return typeof digest === "string" && digest.length > 0 ? digest : null;
}

/**
 * The message shown on the 500 page. Never the error's own message, which
 * for errors thrown in the browser can expose internals; instead a generic
 * explanation plus, when there is one, the digest as a reference that users
 * can quote and admins can find in the server logs.
 */
export function serverErrorMessage(error: unknown): string {
  const digest = errorDigestOf(error);
  return digest
    ? `${SERVER_ERROR_MESSAGE} Error reference: ${digest}`
    : SERVER_ERROR_MESSAGE;
}
