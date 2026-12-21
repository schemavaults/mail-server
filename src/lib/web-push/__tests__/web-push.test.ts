import { describe, expect, it } from "bun:test";
import {
  concatBytes,
  decodeBase64Url,
  encodeBase64Url,
  utf8,
} from "../base64url";
import {
  encryptPushPayload,
  InvalidPushSubscriptionKeysError,
  MAX_PUSH_PAYLOAD_BYTES,
  PUSH_RECORD_SIZE,
  type PushSubscriptionKeys,
} from "../encryption";
import {
  createVapidAuthorization,
  generateVapidKeyPair,
  InvalidVapidKeyError,
  validateVapidKeyPair,
  vapidSubjectSchema,
} from "../vapid";
import { sendWebPushNotification, isValidWebPushTopic } from "../send";

// The encryption was also checked against the reference implementation
// (`http_ece`, by RFC 8188/8291's author) when it was written; these tests
// decrypt as a browser would (RFC 8291 §3, the user agent's side).

const ECDH_P256 = { name: "ECDH", namedCurve: "P-256" } as const;

async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, [
    "deriveBits",
  ]);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt, info },
      key,
      length * 8,
    ),
  );
}

/** A browser's side of a subscription: its key pair and auth secret. */
async function createUserAgent(): Promise<{
  keys: PushSubscriptionKeys;
  decrypt: (body: Uint8Array<ArrayBuffer>) => Promise<string>;
}> {
  const pair = await crypto.subtle.generateKey(ECDH_P256, true, ["deriveBits"]);
  const publicKey = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey),
  );
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  return {
    keys: {
      p256dh: encodeBase64Url(publicKey),
      auth: encodeBase64Url(authSecret),
    },
    decrypt: async (body) => {
      const salt = body.slice(0, 16);
      const recordSize = new DataView(body.buffer, body.byteOffset).getUint32(16);
      expect(recordSize).toBe(PUSH_RECORD_SIZE);
      const keyIdLength = body[20]!;
      expect(keyIdLength).toBe(65);
      const serverPublicKey = body.slice(21, 21 + keyIdLength);
      const ciphertext = body.slice(21 + keyIdLength);
      const serverKey = await crypto.subtle.importKey(
        "raw",
        serverPublicKey,
        ECDH_P256,
        false,
        [],
      );
      const ecdhSecret = new Uint8Array(
        await crypto.subtle.deriveBits(
          { name: "ECDH", public: serverKey },
          pair.privateKey,
          256,
        ),
      );
      const ikm = await hkdf(
        authSecret,
        ecdhSecret,
        concatBytes(utf8("WebPush: info\0"), publicKey, serverPublicKey),
        32,
      );
      const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
      const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);
      const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, [
        "decrypt",
      ]);
      const record = new Uint8Array(
        await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aesKey, ciphertext),
      );
      // The last record ends with the 0x02 delimiter (no padding here).
      expect(record[record.length - 1]).toBe(0x02);
      return new TextDecoder().decode(record.subarray(0, record.length - 1));
    },
  };
}

describe("base64url", () => {
  it("round-trips bytes without padding", () => {
    const bytes = crypto.getRandomValues(new Uint8Array(65));
    const encoded = encodeBase64Url(bytes);
    expect(encoded).not.toContain("=");
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeBase64Url(encoded)).toEqual(bytes);
  });

  it("accepts padded and standard base64, and rejects anything else", () => {
    expect(decodeBase64Url("+/8=")).toEqual(new Uint8Array([0xfb, 0xff]));
    expect(decodeBase64Url("-_8")).toEqual(new Uint8Array([0xfb, 0xff]));
    expect(() => decodeBase64Url("not base64!")).toThrow(TypeError);
    expect(() => decodeBase64Url("abcde")).toThrow(TypeError);
  });
});

describe("VAPID keys", () => {
  it("generates a 65-byte public point and a 32-byte private scalar that validate", async () => {
    const keys = await generateVapidKeyPair();
    expect(decodeBase64Url(keys.publicKey).length).toBe(65);
    expect(decodeBase64Url(keys.publicKey)[0]).toBe(0x04);
    expect(decodeBase64Url(keys.privateKey).length).toBe(32);
    expect(await validateVapidKeyPair(keys)).toEqual(keys);
  });

  it("normalizes padding and whitespace on import", async () => {
    const keys = await generateVapidKeyPair();
    const padded = {
      publicKey: ` ${keys.publicKey}= `,
      privateKey: `${keys.privateKey}=\n`,
    };
    expect(await validateVapidKeyPair(padded)).toEqual(keys);
  });

  it("rejects halves of different key pairs", async () => {
    const a = await generateVapidKeyPair();
    const b = await generateVapidKeyPair();
    await expect(
      validateVapidKeyPair({ publicKey: a.publicKey, privateKey: b.privateKey }),
    ).rejects.toBeInstanceOf(InvalidVapidKeyError);
  });

  it("rejects malformed keys", async () => {
    const keys = await generateVapidKeyPair();
    for (const bad of [
      { ...keys, publicKey: "short" },
      { ...keys, privateKey: "not base64!" },
      { ...keys, publicKey: encodeBase64Url(new Uint8Array(65)) },
    ]) {
      await expect(validateVapidKeyPair(bad)).rejects.toBeInstanceOf(
        InvalidVapidKeyError,
      );
    }
  });
});

describe("vapidSubjectSchema", () => {
  it("accepts mailto: addresses and https: URLs", () => {
    expect(vapidSubjectSchema.safeParse("mailto:ops@example.com").success).toBe(true);
    expect(vapidSubjectSchema.safeParse("https://example.com/contact").success).toBe(true);
  });

  it("refuses anything push services would reject", () => {
    for (const bad of [
      "ops@example.com",
      "mailto:nobody",
      "http://example.com",
      "https://localhost",
      "",
    ]) {
      expect(vapidSubjectSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("createVapidAuthorization", () => {
  it("signs an ES256 JWT for the endpoint's origin that the public key verifies", async () => {
    const keys = await generateVapidKeyPair();
    const now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const header = await createVapidAuthorization({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc:def",
      credentials: { ...keys, subject: "mailto:ops@example.com" },
      now,
    });
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();
    const [, jwt, k] = match!;
    expect(k).toBe(keys.publicKey);
    const [h, c, s] = jwt!.split(".");
    expect(JSON.parse(new TextDecoder().decode(decodeBase64Url(h!)))).toEqual({
      typ: "JWT",
      alg: "ES256",
    });
    expect(JSON.parse(new TextDecoder().decode(decodeBase64Url(c!)))).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: now / 1000 + 12 * 60 * 60,
      sub: "mailto:ops@example.com",
    });
    const verifyKey = await crypto.subtle.importKey(
      "raw",
      decodeBase64Url(keys.publicKey),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    expect(
      await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        verifyKey,
        decodeBase64Url(s!),
        utf8(`${h}.${c}`),
      ),
    ).toBe(true);
  });

  it("refuses a lifetime over 24 hours", async () => {
    const keys = await generateVapidKeyPair();
    await expect(
      createVapidAuthorization({
        endpoint: "https://fcm.googleapis.com/x",
        credentials: { ...keys, subject: "mailto:ops@example.com" },
        lifetimeSeconds: 25 * 60 * 60,
      }),
    ).rejects.toBeInstanceOf(RangeError);
  });
});

describe("encryptPushPayload", () => {
  it("produces an aes128gcm body only the subscribed browser can decrypt", async () => {
    const userAgent = await createUserAgent();
    const message = JSON.stringify({ title: "5 people joined", body: "Ünïcødé ✓" });
    const body = await encryptPushPayload(utf8(message), userAgent.keys);
    expect(body.length).toBe(86 + utf8(message).length + 17);
    expect(await userAgent.decrypt(body)).toBe(message);

    const otherUserAgent = await createUserAgent();
    await expect(otherUserAgent.decrypt(body)).rejects.toThrow();
  });

  it("uses a fresh salt and key for every message", async () => {
    const userAgent = await createUserAgent();
    const a = await encryptPushPayload(utf8("same"), userAgent.keys);
    const b = await encryptPushPayload(utf8("same"), userAgent.keys);
    expect(a.slice(0, 16)).not.toEqual(b.slice(0, 16));
    expect(a.slice(21, 86)).not.toEqual(b.slice(21, 86));
  });

  it("fits the largest payload in the 4096 bytes push services accept", async () => {
    const userAgent = await createUserAgent();
    const largest = "x".repeat(MAX_PUSH_PAYLOAD_BYTES);
    const body = await encryptPushPayload(utf8(largest), userAgent.keys);
    expect(body.length).toBe(4096);
    expect(await userAgent.decrypt(body)).toBe(largest);
    await expect(
      encryptPushPayload(utf8(`${largest}x`), userAgent.keys),
    ).rejects.toBeInstanceOf(RangeError);
  });

  it("rejects keys that are not a P-256 point and a 16-byte secret", async () => {
    const { keys } = await createUserAgent();
    for (const bad of [
      { ...keys, auth: encodeBase64Url(new Uint8Array(8)) },
      { ...keys, p256dh: encodeBase64Url(new Uint8Array(65)) },
      { ...keys, p256dh: "%%%" },
    ]) {
      await expect(encryptPushPayload(utf8("x"), bad)).rejects.toBeInstanceOf(
        InvalidPushSubscriptionKeysError,
      );
    }
  });
});

describe("sendWebPushNotification", () => {
  async function setup(status: number, responseBody = "") {
    const userAgent = await createUserAgent();
    const keys = await generateVapidKeyPair();
    const requests: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      return new Response(responseBody || null, { status });
    }) as unknown as typeof fetch;
    const send = (payload: string, endpoint = "https://push.example.com/send/abc") =>
      sendWebPushNotification(
        { endpoint, keys: userAgent.keys },
        payload,
        { ...keys, subject: "mailto:ops@example.com" },
        { ttlSeconds: 3600, urgency: "normal", topic: "mailing-list-joins", fetch: fakeFetch },
      );
    return { userAgent, requests, send };
  }

  it("POSTs the encrypted message with the RFC 8030 headers", async () => {
    const { userAgent, requests, send } = await setup(201);
    expect(await send('{"title":"Hi"}')).toEqual({
      outcome: "delivered",
      statusCode: 201,
    });
    expect(requests).toHaveLength(1);
    const { url, init } = requests[0]!;
    expect(url).toBe("https://push.example.com/send/abc");
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("Content-Encoding")).toBe("aes128gcm");
    expect(headers.get("TTL")).toBe("3600");
    expect(headers.get("Urgency")).toBe("normal");
    expect(headers.get("Topic")).toBe("mailing-list-joins");
    expect(headers.get("Authorization")).toStartWith("vapid t=");
    expect(
      await userAgent.decrypt(init.body as Uint8Array<ArrayBuffer>),
    ).toBe('{"title":"Hi"}');
  });

  it("reports 404 and 410 as a subscription that is gone", async () => {
    for (const status of [404, 410]) {
      const { send } = await setup(status, "expired");
      const result = await send("x");
      expect(result.outcome).toBe("gone");
      expect(result.outcome !== "delivered" && result.message).toContain("expired");
    }
  });

  it("reports other errors as failures that keep the subscription", async () => {
    for (const status of [400, 403, 413, 429, 500]) {
      const { send } = await setup(status);
      expect((await send("x")).outcome).toBe("failed");
    }
  });

  it("never throws for a network error or an unusable endpoint", async () => {
    const userAgent = await createUserAgent();
    const keys = await generateVapidKeyPair();
    const failingFetch = (async () => {
      throw new Error("ECONNRESET");
    }) as unknown as typeof fetch;
    const credentials = { ...keys, subject: "mailto:ops@example.com" };
    const result = await sendWebPushNotification(
      { endpoint: "https://push.example.com/x", keys: userAgent.keys },
      "x",
      credentials,
      { ttlSeconds: 60, fetch: failingFetch },
    );
    expect(result).toMatchObject({ outcome: "failed", statusCode: null });
    expect(
      (
        await sendWebPushNotification(
          { endpoint: "http://push.example.com/x", keys: userAgent.keys },
          "x",
          credentials,
          { ttlSeconds: 60, fetch: failingFetch },
        )
      ).outcome,
    ).toBe("gone");
  });

  it("never requests an endpoint that is not a public push service", async () => {
    const userAgent = await createUserAgent();
    const credentials = {
      ...(await generateVapidKeyPair()),
      subject: "mailto:ops@example.com",
    };
    let requests = 0;
    const countingFetch = (async () => {
      requests++;
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;
    for (const endpoint of [
      "https://127.0.0.1/x",
      "https://localhost/x",
      "https://push.example.com:8443/x",
    ]) {
      const result = await sendWebPushNotification(
        { endpoint, keys: userAgent.keys },
        "x",
        credentials,
        { ttlSeconds: 60, fetch: countingFetch },
      );
      expect(result.outcome).toBe("gone");
    }
    expect(requests).toBe(0);
  });

  it("validates topics", () => {
    expect(isValidWebPushTopic("mailing-list-joins")).toBe(true);
    expect(isValidWebPushTopic("has space")).toBe(false);
    expect(isValidWebPushTopic("x".repeat(33))).toBe(false);
  });
});

describe("isAllowedPushEndpoint", () => {
  it("accepts the browsers' push services", async () => {
    const { isAllowedPushEndpoint } = await import("../endpoint");
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc:APA91b",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
      "https://web.push.apple.com/QGq1",
      "https://wns2-par02p.notify.windows.com/w/?token=BQYAAA",
    ]) {
      expect(isAllowedPushEndpoint(endpoint), endpoint).toBe(true);
    }
  });

  it("refuses anything that could point the server at its own network", async () => {
    const { isAllowedPushEndpoint } = await import("../endpoint");
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://127.0.0.1/x",
      "https://2130706433/x",
      "https://0x7f.0.0.1/x",
      "https://[::1]/x",
      "https://localhost/x",
      "https://printer.local/x",
      "https://metadata.google.internal/x",
      "https://intranet/x",
      "https://user:pass@push.example.com/x",
      "https://push.example.com:8443/x",
      `https://push.example.com/${"x".repeat(2100)}`,
      "not a url",
    ]) {
      expect(isAllowedPushEndpoint(endpoint), endpoint).toBe(false);
    }
  });
});
