// Which push subscription endpoints this server agrees to send to. The
// server POSTs to whatever endpoint an admin's browser registered, so it
// only accepts what a browser's push service could hand out: an https URL
// on a public host name. IP literals and local names are refused, so a
// registered "endpoint" cannot point the server at its own network.

/** Longest endpoint URL accepted. */
export const MAX_PUSH_ENDPOINT_LENGTH = 2048;

const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];

/** Whether the server may send push messages to `endpoint`. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > MAX_PUSH_ENDPOINT_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username !== "" || url.password !== "") return false;
  if (url.port !== "" && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  // IPv6 literals are bracketed; IPv4 literals are all digits and dots
  // (WHATWG URL parsing already normalized forms like 0x7f.1).
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return false;
  if (!host.includes(".")) return false;
  if (host === "localhost" || LOCAL_SUFFIXES.some((s) => host.endsWith(s))) {
    return false;
  }
  return true;
}
