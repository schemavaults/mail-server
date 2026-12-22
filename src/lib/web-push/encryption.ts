// Message encryption for Web Push (RFC 8291) with the `aes128gcm` content
// coding (RFC 8188): only the browser that subscribed can read a push
// message, not the push service relaying it. WebCrypto only.
//
// For each message: a fresh ECDH key pair (the "application server" key
// pair of RFC 8291 §3.1) agrees a secret with the subscription's `p256dh`
// key; HKDF mixes in the subscription's `auth` secret and a random salt to
// derive the AES-128-GCM key and nonce; the body is one record:
//
//   salt (16) | record size (uint32) | key id length (1) = 65 | ephemeral
//   public key (65) | AES-GCM(plaintext || 0x02)

import { concatBytes, decodeBase64Url, utf8 } from "./base64url";

/** A push subscription's keys, as `PushSubscription.toJSON().keys` has them. */
export interface PushSubscriptionKeys {
  /** The browser's P-256 public key, 65 bytes, base64url. */
  p256dh: string;
  /** The 16-byte authentication secret, base64url. */
  auth: string;
}

/** Record size written into the header (RFC 8188 §2.1). */
export const PUSH_RECORD_SIZE = 4096;

/** salt + record size + key id length + 65-byte key id. */
const HEADER_BYTES = 16 + 4 + 1 + 65;
/** The padding delimiter (0x02, last record) plus the 16-byte GCM tag. */
const RECORD_OVERHEAD_BYTES = 1 + 16;

/**
 * Largest plaintext one push message can carry: push services accept bodies
 * of up to 4096 bytes (RFC 8030 §7.2), header included.
 */
export const MAX_PUSH_PAYLOAD_BYTES =
  PUSH_RECORD_SIZE - HEADER_BYTES - RECORD_OVERHEAD_BYTES;

/** Keys that are not a P-256 point and a 16-byte secret. */
export class InvalidPushSubscriptionKeysError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "InvalidPushSubscriptionKeysError";
  }
}

const ECDH_P256 = { name: "ECDH", namedCurve: "P-256" } as const;

async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  lengthBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, [
    "deriveBits",
  ]);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt, info },
      key,
      lengthBytes * 8,
    ),
  );
}

/** Decodes and checks a subscription's keys. */
export function decodePushSubscriptionKeys(keys: PushSubscriptionKeys): {
  userAgentPublicKey: Uint8Array<ArrayBuffer>;
  authSecret: Uint8Array<ArrayBuffer>;
} {
  let userAgentPublicKey: Uint8Array<ArrayBuffer>;
  let authSecret: Uint8Array<ArrayBuffer>;
  try {
    userAgentPublicKey = decodeBase64Url(keys.p256dh);
    authSecret = decodeBase64Url(keys.auth);
  } catch {
    throw new InvalidPushSubscriptionKeysError(
      "The subscription keys are not base64url.",
    );
  }
  if (userAgentPublicKey.length !== 65 || userAgentPublicKey[0] !== 0x04) {
    throw new InvalidPushSubscriptionKeysError(
      "The subscription's p256dh key must be a 65-byte uncompressed P-256 point.",
    );
  }
  if (authSecret.length !== 16) {
    throw new InvalidPushSubscriptionKeysError(
      "The subscription's auth secret must be 16 bytes.",
    );
  }
  return { userAgentPublicKey, authSecret };
}

export interface EncryptPushPayloadOptions {
  /** Fixed salt (16 bytes) for tests; random otherwise. */
  salt?: Uint8Array<ArrayBuffer>;
  /** Fixed ephemeral ECDH key pair for tests; fresh otherwise. */
  applicationServerKeys?: CryptoKeyPair;
}

/**
 * Encrypts `plaintext` for one push subscription, returning the request
 * body to send with `Content-Encoding: aes128gcm`. Throws
 * {@link InvalidPushSubscriptionKeysError} for unusable keys and a
 * RangeError for a payload over {@link MAX_PUSH_PAYLOAD_BYTES}.
 */
export async function encryptPushPayload(
  plaintext: Uint8Array,
  keys: PushSubscriptionKeys,
  options: EncryptPushPayloadOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  if (plaintext.length > MAX_PUSH_PAYLOAD_BYTES) {
    throw new RangeError(
      `A push message can carry at most ${MAX_PUSH_PAYLOAD_BYTES} bytes (got ${plaintext.length}).`,
    );
  }
  const { userAgentPublicKey, authSecret } = decodePushSubscriptionKeys(keys);

  let userAgentKey: CryptoKey;
  try {
    userAgentKey = await crypto.subtle.importKey(
      "raw",
      userAgentPublicKey,
      ECDH_P256,
      false,
      [],
    );
  } catch {
    throw new InvalidPushSubscriptionKeysError(
      "The subscription's p256dh key is not a point on P-256.",
    );
  }

  const serverKeys =
    options.applicationServerKeys ??
    (await crypto.subtle.generateKey(ECDH_P256, true, ["deriveBits"]));
  const serverPublicKey = new Uint8Array(
    await crypto.subtle.exportKey("raw", serverKeys.publicKey),
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: userAgentKey },
      serverKeys.privateKey,
      256,
    ),
  );

  // RFC 8291 §3.3–3.4.
  const keyInfo = concatBytes(
    utf8("WebPush: info\0"),
    userAgentPublicKey,
    serverPublicKey,
  );
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);

  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(16));
  if (salt.length !== 16) throw new RangeError("The salt must be 16 bytes.");
  const contentEncryptionKey = await hkdf(
    salt,
    ikm,
    utf8("Content-Encoding: aes128gcm\0"),
    16,
  );
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);

  // One record, so it is the last: the 0x02 delimiter, no padding.
  const record = concatBytes(plaintext, new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey(
    "raw",
    contentEncryptionKey,
    "AES-GCM",
    false,
    ["encrypt"],
  );
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, tagLength: 128 },
      aesKey,
      record,
    ),
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, PUSH_RECORD_SIZE, false);
  return concatBytes(
    salt,
    recordSize,
    new Uint8Array([serverPublicKey.length]),
    serverPublicKey,
    ciphertext,
  );
}
