// VAPID (RFC 8292): how this server identifies itself to browsers' push
// services. A deployment has one ECDSA P-256 key pair; browsers subscribe
// with its public key (`applicationServerKey`) and every push request is
// signed with its private key. Keys use the format every Web Push library
// shares: the public key as the 65-byte uncompressed point, the private key
// as the 32-byte scalar `d`, both base64url without padding.
//
// WebCrypto only (no dependencies), so it runs in Node, Bun and the edge.

import { z } from "@/lib/zod-openapi";
import { decodeBase64Url, encodeBase64Url, utf8 } from "./base64url";

/** A deployment's VAPID key pair, base64url encoded (see above). */
export interface VapidKeyPair {
  /** 65-byte uncompressed P-256 point (0x04 || x || y). */
  publicKey: string;
  /** 32-byte private scalar `d`. */
  privateKey: string;
}

/** What signing a push request takes: the key pair and the subject. */
export interface VapidCredentials extends VapidKeyPair {
  /** `mailto:` address or `https:` URL push services can contact. */
  subject: string;
}

/** A key pair that is malformed or whose halves do not belong together. */
export class InvalidVapidKeyError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "InvalidVapidKeyError";
  }
}

const P256 = { name: "ECDSA", namedCurve: "P-256" } as const;
const ES256 = { name: "ECDSA", hash: "SHA-256" } as const;

/** Longest a VAPID JWT may be valid for (RFC 8292 §2: at most 24 hours). */
export const VAPID_JWT_MAX_LIFETIME_SECONDS = 24 * 60 * 60;
/** How long the JWTs this server signs are valid for. */
export const VAPID_JWT_LIFETIME_SECONDS = 12 * 60 * 60;

/**
 * The VAPID subject: a `mailto:` address or an `https:` URL (RFC 8292 §2.1)
 * the push service can reach the sender at. Apple's push service refuses
 * anything else, including `localhost` addresses.
 */
export const vapidSubjectSchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .refine(
    (value) => {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return false;
      }
      if (url.protocol === "mailto:") {
        return /^[^\s@/?#]+@[^\s@/?#]+\.[^\s@/?#]+$/.test(url.pathname);
      }
      return url.protocol === "https:" && url.hostname !== "localhost";
    },
    {
      message:
        "The subject must be a mailto: address (mailto:admin@example.com) or an https: URL.",
    },
  )
  .openapi({
    description:
      "How push services can contact this deployment's operator (RFC 8292): a `mailto:` address or an `https:` URL.",
    example: "mailto:support@example.com",
  });

function decodeKey(value: string, length: number, label: string): Uint8Array<ArrayBuffer> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = decodeBase64Url(value.trim());
  } catch {
    throw new InvalidVapidKeyError(`The ${label} is not base64url.`);
  }
  if (bytes.length !== length) {
    throw new InvalidVapidKeyError(
      `The ${label} must be ${length} bytes (got ${bytes.length}).`,
    );
  }
  return bytes;
}

/** The private key as a JWK (WebCrypto cannot import a bare P-256 scalar). */
function privateJwk(keys: VapidKeyPair): JsonWebKey {
  const publicBytes = decodeKey(keys.publicKey, 65, "public key");
  if (publicBytes[0] !== 0x04) {
    throw new InvalidVapidKeyError(
      "The public key must be an uncompressed P-256 point (starting with 0x04).",
    );
  }
  decodeKey(keys.privateKey, 32, "private key");
  return {
    kty: "EC",
    crv: "P-256",
    x: encodeBase64Url(publicBytes.subarray(1, 33)),
    y: encodeBase64Url(publicBytes.subarray(33, 65)),
    d: keys.privateKey.trim().replace(/=+$/, ""),
    ext: true,
  };
}

async function importSigningKey(keys: VapidKeyPair): Promise<CryptoKey> {
  try {
    return await crypto.subtle.importKey(
      "jwk",
      privateJwk(keys),
      P256,
      false,
      ["sign"],
    );
  } catch (e: unknown) {
    if (e instanceof InvalidVapidKeyError) throw e;
    throw new InvalidVapidKeyError("The key pair is not a valid P-256 key.");
  }
}

/** Creates a fresh VAPID key pair. */
export async function generateVapidKeyPair(): Promise<VapidKeyPair> {
  const pair = await crypto.subtle.generateKey(P256, true, ["sign", "verify"]);
  const publicRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey),
  );
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  if (typeof jwk.d !== "string") {
    throw new Error("WebCrypto exported a P-256 private key without 'd'.");
  }
  return { publicKey: encodeBase64Url(publicRaw), privateKey: jwk.d };
}

/**
 * Checks that both keys are well formed and belong together (a signature
 * made with the private key verifies with the public key), returning them
 * normalized (trimmed, unpadded). Throws {@link InvalidVapidKeyError}.
 */
export async function validateVapidKeyPair(
  keys: VapidKeyPair,
): Promise<VapidKeyPair> {
  const normalized: VapidKeyPair = {
    publicKey: encodeBase64Url(decodeKey(keys.publicKey, 65, "public key")),
    privateKey: encodeBase64Url(decodeKey(keys.privateKey, 32, "private key")),
  };
  const signingKey = await importSigningKey(normalized);
  let verifyKey: CryptoKey;
  try {
    verifyKey = await crypto.subtle.importKey(
      "raw",
      decodeBase64Url(normalized.publicKey),
      P256,
      false,
      ["verify"],
    );
  } catch {
    throw new InvalidVapidKeyError("The public key is not a P-256 point.");
  }
  const probe = utf8("vapid key pair check");
  const signature = await crypto.subtle.sign(ES256, signingKey, probe);
  if (!(await crypto.subtle.verify(ES256, verifyKey, signature, probe))) {
    throw new InvalidVapidKeyError(
      "The private key does not belong to the public key.",
    );
  }
  return normalized;
}

export interface CreateVapidAuthorizationOptions {
  /** The push subscription's endpoint; its origin is the JWT audience. */
  endpoint: string;
  credentials: VapidCredentials;
  /** Unix epoch milliseconds; defaults to now. */
  now?: number;
  /** JWT lifetime; defaults to {@link VAPID_JWT_LIFETIME_SECONDS}. */
  lifetimeSeconds?: number;
}

/**
 * The `Authorization` header value of a push request (RFC 8292 §3):
 * `vapid t=<ES256 JWT>, k=<public key>`.
 */
export async function createVapidAuthorization({
  endpoint,
  credentials,
  now = Date.now(),
  lifetimeSeconds = VAPID_JWT_LIFETIME_SECONDS,
}: CreateVapidAuthorizationOptions): Promise<string> {
  if (lifetimeSeconds <= 0 || lifetimeSeconds > VAPID_JWT_MAX_LIFETIME_SECONDS) {
    throw new RangeError("A VAPID JWT must be valid for at most 24 hours.");
  }
  const header = encodeBase64Url(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = encodeBase64Url(
    utf8(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(now / 1000) + lifetimeSeconds,
        sub: credentials.subject,
      }),
    ),
  );
  const signingInput = `${header}.${claims}`;
  const key = await importSigningKey(credentials);
  // WebCrypto's ECDSA signature is already JWS's raw r || s (64 bytes).
  const signature = new Uint8Array(
    await crypto.subtle.sign(ES256, key, utf8(signingInput)),
  );
  const jwt = `${signingInput}.${encodeBase64Url(signature)}`;
  return `vapid t=${jwt}, k=${encodeBase64Url(decodeBase64Url(credentials.publicKey))}`;
}

