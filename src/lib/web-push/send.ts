// Sends one Web Push message (RFC 8030) to one subscription: encrypts the
// payload for it (./encryption.ts), signs the request with the deployment's
// VAPID key (./vapid.ts) and POSTs it to the subscription's push service.
// Never throws: every outcome is a result, so a caller fanning out to many
// devices handles each the same way.

import { utf8 } from "./base64url";
import {
  encryptPushPayload,
  InvalidPushSubscriptionKeysError,
  type PushSubscriptionKeys,
} from "./encryption";
import { createVapidAuthorization, type VapidCredentials } from "./vapid";
import { isAllowedPushEndpoint } from "./endpoint";

/** Where and how to reach one browser: `PushSubscription.toJSON()`'s fields. */
export interface WebPushSubscriptionTarget {
  endpoint: string;
  keys: PushSubscriptionKeys;
}

/** RFC 8030 §5.3 message urgency. */
export type WebPushUrgency = "very-low" | "low" | "normal" | "high";

export interface SendWebPushOptions {
  /**
   * How long the push service keeps an undelivered message, in seconds
   * (RFC 8030 §5.2); 0 = deliver now or never.
   */
  ttlSeconds: number;
  urgency?: WebPushUrgency;
  /**
   * RFC 8030 §5.4 topic: an undelivered message with the same topic is
   * replaced by this one, so a device that was offline gets only the
   * latest. At most 32 URL-safe base64 characters.
   */
  topic?: string;
  /** Defaults to the global fetch; tests inject one. */
  fetch?: typeof fetch;
  /** Unix epoch milliseconds, for the VAPID JWT; defaults to now. */
  now?: number;
  /** Request timeout; default 10 seconds. */
  timeoutMs?: number;
}

/**
 * - `delivered`: the push service accepted the message (2xx).
 * - `gone`: the subscription no longer exists or can never work (404/410,
 *   or keys that are not a valid P-256 point): forget it.
 * - `failed`: anything else (rate limits, outages, a VAPID key the push
 *   service refused, network errors); the subscription may still work.
 */
export type WebPushSendResult =
  | { outcome: "delivered"; statusCode: number }
  | { outcome: "gone"; statusCode: number | null; message: string }
  | { outcome: "failed"; statusCode: number | null; message: string };

const TOPIC_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

/** Whether a string is a valid RFC 8030 `Topic` header value. */
export function isValidWebPushTopic(topic: string): boolean {
  return TOPIC_PATTERN.test(topic);
}

async function responseDetail(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim();
    return text.length > 0 ? `: ${text.slice(0, 300)}` : "";
  } catch {
    return "";
  }
}

/** Encrypts and sends `payload` to one subscription. */
export async function sendWebPushNotification(
  subscription: WebPushSubscriptionTarget,
  payload: string | Uint8Array,
  credentials: VapidCredentials,
  options: SendWebPushOptions,
): Promise<WebPushSendResult> {
  if (options.topic !== undefined && !isValidWebPushTopic(options.topic)) {
    throw new TypeError(`Invalid Web Push topic '${options.topic}'.`);
  }
  if (!Number.isInteger(options.ttlSeconds) || options.ttlSeconds < 0) {
    throw new RangeError("ttlSeconds must be a non-negative integer.");
  }

  let endpoint: URL;
  try {
    endpoint = new URL(subscription.endpoint);
  } catch {
    return { outcome: "gone", statusCode: null, message: "Invalid endpoint URL." };
  }
  if (endpoint.protocol !== "https:") {
    return { outcome: "gone", statusCode: null, message: "Endpoint is not https." };
  }
  // The server POSTs to stored URLs: never to a host a push service would
  // not use (IP literals, local names, other ports), however it was stored.
  if (!isAllowedPushEndpoint(subscription.endpoint)) {
    return {
      outcome: "gone",
      statusCode: null,
      message: "Endpoint is not a public push service URL.",
    };
  }

  let body: Uint8Array<ArrayBuffer>;
  let authorization: string;
  try {
    body = await encryptPushPayload(
      typeof payload === "string" ? utf8(payload) : payload,
      subscription.keys,
    );
    authorization = await createVapidAuthorization({
      endpoint: endpoint.toString(),
      credentials,
      now: options.now,
    });
  } catch (e: unknown) {
    if (e instanceof InvalidPushSubscriptionKeysError) {
      return { outcome: "gone", statusCode: null, message: e.message };
    }
    return {
      outcome: "failed",
      statusCode: null,
      message: e instanceof Error ? e.message : "Failed to prepare the message.",
    };
  }

  const headers: Record<string, string> = {
    Authorization: authorization,
    TTL: String(options.ttlSeconds),
    "Content-Encoding": "aes128gcm",
    "Content-Type": "application/octet-stream",
  };
  if (options.urgency) headers["Urgency"] = options.urgency;
  if (options.topic) headers["Topic"] = options.topic;

  const doFetch = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await doFetch(endpoint.toString(), {
      method: "POST",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  } catch (e: unknown) {
    return {
      outcome: "failed",
      statusCode: null,
      message: `Push service unreachable: ${e instanceof Error ? e.message : String(e)}`,
    };
  }

  if (response.ok) {
    // Drain the (usually empty) body so the connection can be reused.
    await response.body?.cancel().catch(() => undefined);
    return { outcome: "delivered", statusCode: response.status };
  }
  const detail = await responseDetail(response);
  if (response.status === 404 || response.status === 410) {
    return {
      outcome: "gone",
      statusCode: response.status,
      message: `The subscription has expired or was unsubscribed (${response.status})${detail}`,
    };
  }
  return {
    outcome: "failed",
    statusCode: response.status,
    message: `The push service answered ${response.status}${detail}`,
  };
}
