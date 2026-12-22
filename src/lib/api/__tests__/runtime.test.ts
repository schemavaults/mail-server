import { afterEach, describe, expect, it, mock } from "bun:test";
import { OperationError } from "@schemavaults/openapi-operations";
// The real helpers behind the mocked SDK entry point below (imported from
// its implementation files, which the mock does not replace): mock.module is
// process-wide, and other modules (./token-revocation) use them.
import {
  accessTokenFromCookieValue,
  bearerTokenFromAuthorizationHeader,
  SCHEMAVAULTS_AUTH_RESOLVER_ERROR_CODES,
} from "@schemavaults/auth-server-sdk/dist/openapi-operations/create-schemavaults-auth-resolvers.js";
import { readCookie } from "@schemavaults/auth-server-sdk/dist/openapi-operations/read-cookie.js";
import { formatScope } from "@schemavaults/auth-common/scopes";
import {
  MAIL_SERVER_SIGN_IN_SCOPE,
  mailServerApiScopes,
} from "@/lib/mail-server-api-scopes";

// Exercises the route handlers the operations runtime serves, end to end
// through `serveOperations()`: credential resolution, the admin-only rule for
// access tokens, the API scope each operation requires, API keys, request
// validation and CORS. Credential
// verification and the CORS allowlist are stubbed so no database or auth
// server is needed; the operations exercised never reach the database.

const VALID_API_KEY = "svlts_mail_pk_valid-test-key";
const VALID_API_KEY_ID = "0f4b4a52-8b1f-4f8e-9b7a-3f4d1e2c5a6b";
/** An admin signed in to the mail server's console: every API scope. */
const ADMIN_TOKEN = "admin-access-token";
/** An admin's token granted no API scope (e.g. signed in before scopes). */
const UNSCOPED_ADMIN_TOKEN = "unscoped-admin-access-token";
/** An admin's token granted `mail:templates.read` only. */
const TEMPLATES_ONLY_ADMIN_TOKEN = "templates-only-admin-access-token";
/** Makes the stubbed SDK resolver fail as when JWKS access is unconfigured. */
const UNCONFIGURED_TOKEN = "token-while-auth-is-unconfigured";
const USER_TOKEN = "non-admin-access-token";
const ALLOWED_ORIGIN = "https://allowed.example";

function bearerToken(req: Pick<Request, "headers">): string | null {
  const header = req.headers.get("authorization");
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
}

mock.module("@/lib/api-keys/validateApiKeyFromRequest", () => ({
  requestLooksLikeApiKeyAuth: (req: Request) =>
    bearerToken(req)?.startsWith("svlts_mail_pk_") ?? false,
  validateApiKeyFromRequest: async (req: Request) =>
    bearerToken(req) === VALID_API_KEY
      ? { valid: true, record: { api_key_id: VALID_API_KEY_ID } }
      : { valid: false },
}));

mock.module("@schemavaults/auth-server-sdk/openapi-operations", () => ({
  accessTokenFromCookieValue,
  bearerTokenFromAuthorizationHeader,
  readCookie,
  SCHEMAVAULTS_AUTH_RESOLVER_ERROR_CODES,
  createSchemaVaultsAuthResolvers: () => ({
    "schemavaults-access-token": async (
      c: { req: { raw: Request } },
      scheme: { name: string },
    ) => {
      const token = bearerToken(c.req.raw);
      if (token === null) return null;
      if (token === UNCONFIGURED_TOKEN) {
        throw new OperationError(500, {
          error: "auth_not_configured",
          message:
            "Authentication is not configured on this server: the 'SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY' environment variable is not set",
        });
      }
      const scopeOfToken: Record<string, string> = {
        [ADMIN_TOKEN]: formatScope(MAIL_SERVER_SIGN_IN_SCOPE),
        [UNSCOPED_ADMIN_TOKEN]: "openid email profile",
        [TEMPLATES_ONLY_ADMIN_TOKEN]: mailServerApiScopes.templatesRead.scope,
        [USER_TOKEN]: formatScope(MAIL_SERVER_SIGN_IN_SCOPE),
      };
      const scope = scopeOfToken[token];
      if (scope === undefined) {
        throw new OperationError(401, {
          error: "invalid_token",
          message: "The access token is invalid or has expired",
        });
      }
      const admin = token !== USER_TOKEN;
      return {
        scheme: scheme.name,
        user: { uid: "8d7f6e5c-4b3a-4291-8f7e-6d5c4b3a2910", admin },
        isAdmin: admin,
        scope,
      };
    },
    "schemavaults-access-token-cookie": async () => null,
  }),
}));

mock.module("@/lib/cors", () => ({
  corsPreflightResponse: async (req: Request) => {
    const headers = new Headers();
    if (req.headers.get("origin") === ALLOWED_ORIGIN) {
      headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
    }
    return new Response(null, { status: 204, headers });
  },
  applyCorsHeaders: async (req: Request, res: Response) => {
    if (req.headers.get("origin") === ALLOWED_ORIGIN) {
      res.headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
    }
    return res;
  },
}));

const adminTemplates = await import("@/app/api/admin/templates/route");
const templates = await import("@/app/api/templates/route");
const unsubscribe = await import("@/app/api/mailing-lists/unsubscribe/route");
const join = await import("@/app/api/mailing-lists/join/route");
const subscribers = await import(
  "@/app/api/mailing-lists/subscribers/route"
);
const allowlist = await import(
  "@/app/api/admin/api-keys/[api_key_id]/allowlist/route"
);
const openApiJson = await import("@/app/api/openapi.json/route");
const emailSendStats = await import("@/app/api/admin/email-send-stats/route");
const deploymentSettings = await import("@/app/api/admin/settings/route");
const oneClickUnsubscribe = await import(
  "@/app/api/mailing-lists/unsubscribe/one-click/route"
);
const reconfirm = await import("@/app/api/mailing-lists/reconfirm/route");
const adminBranding = await import(
  "@/app/api/admin/branding/[asset_kind]/route"
);
// The summaries dispatcher reads the database; the scheduler tests below
// only check who may run it.
const summaryRuns: number[] = [];
mock.module("@/lib/push-notifications/server", () => ({
  scheduleMailingListJoinDigests: () => undefined,
  runMailingListJoinDigests: async () => {
    summaryRuns.push(Date.now());
    return {
      configured: true,
      candidates: 1,
      due: 1,
      notified: 1,
      devices_delivered: 2,
      devices_failed: 0,
      devices_removed: 0,
    };
  },
}));
const pushSummaries = await import(
  "@/app/api/cron/push-notification-summaries/route"
);
const pushVapid = await import("@/app/api/admin/push-notifications/vapid/route");
const pushSubscriptions = await import(
  "@/app/api/admin/push-notifications/subscriptions/route"
);
const pushPreferences = await import(
  "@/app/api/admin/push-notifications/preferences/route"
);
const pushTest = await import("@/app/api/admin/push-notifications/test/route");
const { serveOperations } = await import("../app");
const { apiKeyIdOf } = await import("../define-operation");
const { mailApiKeyScheme, accessTokenBearerScheme, apiKeyOrAdminAuth } =
  await import("../auth-schemes");
const { sendEmail } = await import("@/app/api/send/operations");

function request(
  path: string,
  init: RequestInit & { token?: string } = {},
): Request {
  const headers = new Headers(init.headers);
  if (init.token) headers.set("Authorization", `Bearer ${init.token}`);
  return new Request(`http://localhost${path}`, { ...init, headers });
}

async function json(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe("admin-only operations", () => {
  it("answer 401 with a challenge when no credential is presented", async () => {
    const res = await adminTemplates.GET(request("/api/admin/templates"));
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain("Bearer");
    expect(await json(res)).toMatchObject({
      success: false,
      error: "unauthorized",
    });
  });

  it("serve an admin's access token", async () => {
    const res = await adminTemplates.GET(
      request("/api/admin/templates", { token: ADMIN_TOKEN }),
    );
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.success).toBe(true);
    expect(body.data).toContain("mailing-list-confirmation");
  });

  it("refuse a non-admin user's access token", async () => {
    const res = await adminTemplates.GET(
      request("/api/admin/templates", { token: USER_TOKEN }),
    );
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({ error: "forbidden" });
  });

  it("hide auth configuration details from callers", async () => {
    const res = await adminTemplates.GET(
      request("/api/admin/templates", { token: UNCONFIGURED_TOKEN }),
    );
    expect(res.status).toBe(500);
    const body = await json(res);
    expect(body.message).toBe("Internal Server Error");
    expect(JSON.stringify(body)).not.toContain("SCHEMAVAULTS_AUTH_JWKS");
  });

  it("do not accept an API key", async () => {
    const res = await adminTemplates.GET(
      request("/api/admin/templates", { token: VALID_API_KEY }),
    );
    expect(res.status).toBe(401);
  });

  it("validate path parameters before the handler runs", async () => {
    const res = await allowlist.GET(
      request("/api/admin/api-keys/not-a-uuid/allowlist", {
        token: ADMIN_TOKEN,
      }),
    );
    expect(res.status).toBe(400);
    const body = await json(res);
    expect(body.error).toBe("validation_error");
    expect(body.issues).toContainEqual(
      expect.objectContaining({
        location: "params",
        message: "Invalid api_key_id; must be a valid UUID.",
      }),
    );
  });
});

describe("API scopes", () => {
  it("refuse an admin's token without the operation's scope", async () => {
    const res = await adminTemplates.GET(
      request("/api/admin/templates", { token: UNSCOPED_ADMIN_TOKEN }),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("WWW-Authenticate")).toBe(
      'Bearer error="insufficient_scope", scope="mail:templates.read"',
    );
    expect(await json(res)).toMatchObject({
      success: false,
      error: "insufficient_scope",
      details: {
        required_scopes: ["mail:templates.read"],
        missing_scopes: ["mail:templates.read"],
      },
    });
  });

  it("serve a token only the operations its scopes cover", async () => {
    const templatesRes = await adminTemplates.GET(
      request("/api/admin/templates", { token: TEMPLATES_ONLY_ADMIN_TOKEN }),
    );
    expect(templatesRes.status).toBe(200);

    const statsRes = await emailSendStats.GET(
      request("/api/admin/email-send-stats?from=0&to=1", {
        token: TEMPLATES_ONLY_ADMIN_TOKEN,
      }),
    );
    expect(statsRes.status).toBe(403);
    expect(await json(statsRes)).toMatchObject({
      error: "insufficient_scope",
      details: { missing_scopes: ["mail:send-log.read"] },
    });
  });

  it("check the scope before the request body", async () => {
    // Nothing about the request is looked at for a token without the scope.
    const res = await deploymentSettings.PATCH(
      request("/api/admin/settings", {
        method: "PATCH",
        token: TEMPLATES_ONLY_ADMIN_TOKEN,
        headers: { "Content-Type": "application/json" },
        body: "not json",
      }),
    );
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({ error: "insufficient_scope" });
  });

  it("apply to admins' tokens on operations that also take API keys", async () => {
    const res = await templates.GET(
      request("/api/templates", { token: UNSCOPED_ADMIN_TOKEN }),
    );
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({ error: "insufficient_scope" });
  });

  it("let API keys call what their fixed scopes cover", async () => {
    const res = await templates.GET(
      request("/api/templates", { token: VALID_API_KEY }),
    );
    expect(res.status).toBe(200);
  });

  it("refuse to define an API-key operation requiring a scope keys lack", () => {
    expect(() =>
      apiKeyOrAdminAuth(mailServerApiScopes.apiKeysWrite, "Never callable."),
    ).toThrow("API keys do not hold the scope 'mail:api-keys.write'");
  });
});

describe("email send stats", () => {
  const DAY = 24 * 60 * 60 * 1000;

  async function stats(query: string, token: string = ADMIN_TOKEN) {
    const res = await emailSendStats.GET(
      request(`/api/admin/email-send-stats?${query}`, { token }),
    );
    return { status: res.status, body: await json(res) };
  }

  it("is admin-only", async () => {
    const { status } = await stats(`from=0&to=${DAY}`, USER_TOKEN);
    expect(status).toBe(403);
  });

  it("refuses a time zone that is not an IANA name", async () => {
    for (const timezone of ["Mars/Olympus", "+05:30"]) {
      const { status, body } = await stats(
        `from=0&to=${DAY}&timezone=${encodeURIComponent(timezone)}`,
      );
      expect(status, timezone).toBe(400);
      expect(body.error).toBe("validation_error");
    }
  });

  it("refuses an empty range", async () => {
    const { status, body } = await stats(`from=${DAY}&to=${DAY}`);
    expect(status).toBe(400);
    expect(body.error).toBe("invalid_range");
  });

  it("refuses a range spanning too many buckets", async () => {
    const { status, body } = await stats(
      `from=0&to=${365 * DAY}&granularity=hour`,
    );
    expect(status).toBe(400);
    expect(body.error).toBe("too_many_buckets");
  });
});

describe("mailing list subscribers", () => {
  const LIST_ID = "6f9d2a1e-3b4c-4d5e-8f60-718293a4b5c6";

  async function list(query: string, token: string = ADMIN_TOKEN) {
    const res = await subscribers.GET(
      request(`/api/mailing-lists/subscribers?${query}`, { token }),
    );
    return { status: res.status, body: await json(res) };
  }

  it("are admin-only", async () => {
    const { status } = await list(`mailing_list_id=${LIST_ID}`, USER_TOKEN);
    expect(status).toBe(403);
  });

  it("refuse an unknown status filter", async () => {
    const { status, body } = await list(
      `mailing_list_id=${LIST_ID}&status=removed`,
    );
    expect(status).toBe(400);
    expect(body.error).toBe("validation_error");
  });

  it("require a mailing list ID", async () => {
    const { status, body } = await list("status=active");
    expect(status).toBe(400);
    expect(body.error).toBe("validation_error");
  });
});

describe("deployment settings", () => {
  async function patch(body: unknown, token: string = ADMIN_TOKEN) {
    const res = await deploymentSettings.PATCH(
      request("/api/admin/settings", {
        method: "PATCH",
        token,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, body: await json(res) };
  }

  it("are admin-only", async () => {
    const { status } = await patch({ default_time_zone: "UTC" }, USER_TOKEN);
    expect(status).toBe(403);
  });

  it("refuse a time zone that is not an IANA name", async () => {
    for (const default_time_zone of ["Mars/Olympus", "+05:30", 42]) {
      const { status, body } = await patch({ default_time_zone });
      expect(status, String(default_time_zone)).toBe(400);
      expect(body.error).toBe("validation_error");
    }
  });

  it("refuse an update that changes nothing", async () => {
    const { status, body } = await patch({});
    expect(status).toBe(400);
    expect(body.error).toBe("nothing_to_update");
  });

  it("refuse a sender identification setting that is too long", async () => {
    const { status, body } = await patch({
      sender_mailing_address: "x".repeat(501),
    });
    expect(status).toBe(400);
    expect(body.error).toBe("validation_error");
  });
});

describe("push notification summaries (scheduler)", () => {
  const CRON_SECRET = "a-scheduler-secret-of-32-characters";
  const original = process.env.CRON_SECRET;
  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it("run for a scheduler presenting CRON_SECRET, by GET (Vercel Cron) or POST", async () => {
    process.env.CRON_SECRET = CRON_SECRET;
    const before = summaryRuns.length;
    const get = await pushSummaries.GET(
      request("/api/cron/push-notification-summaries", { token: CRON_SECRET }),
    );
    expect(get.status).toBe(200);
    expect(await json(get)).toMatchObject({
      success: true,
      data: { notified: 1 },
      message: "Sent 1 summary.",
    });
    const post = await pushSummaries.POST(
      request("/api/cron/push-notification-summaries", {
        method: "POST",
        token: CRON_SECRET,
      }),
    );
    expect(post.status).toBe(200);
    expect(summaryRuns.length).toBe(before + 2);
  });

  it("refuse a wrong secret, and every secret while CRON_SECRET is unset or short", async () => {
    process.env.CRON_SECRET = CRON_SECRET;
    const wrong = await pushSummaries.GET(
      request("/api/cron/push-notification-summaries", {
        token: `${CRON_SECRET}x`,
      }),
    );
    expect(wrong.status).toBe(401);

    delete process.env.CRON_SECRET;
    const unset = await pushSummaries.GET(
      request("/api/cron/push-notification-summaries", { token: CRON_SECRET }),
    );
    expect(unset.status).toBe(401);

    process.env.CRON_SECRET = "short-secret";
    const short = await pushSummaries.GET(
      request("/api/cron/push-notification-summaries", {
        token: "short-secret",
      }),
    );
    expect(short.status).toBe(401);
  });

  it("let admins run it too, with the notifications scope", async () => {
    const admin = await pushSummaries.GET(
      request("/api/cron/push-notification-summaries", { token: ADMIN_TOKEN }),
    );
    expect(admin.status).toBe(200);
    const unscoped = await pushSummaries.GET(
      request("/api/cron/push-notification-summaries", {
        token: TEMPLATES_ONLY_ADMIN_TOKEN,
      }),
    );
    expect(unscoped.status).toBe(403);
    const user = await pushSummaries.GET(
      request("/api/cron/push-notification-summaries", { token: USER_TOKEN }),
    );
    expect(user.status).toBe(403);
  });

  it("do not accept the scheduler secret anywhere else", async () => {
    process.env.CRON_SECRET = CRON_SECRET;
    const res = await pushPreferences.GET(
      request("/api/admin/push-notifications/preferences", {
        token: CRON_SECRET,
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe("push notification settings and devices", () => {
  async function send(
    handler: (req: Request) => Response | Promise<Response>,
    path: string,
    method: string,
    body: unknown,
    token: string = ADMIN_TOKEN,
  ) {
    const res = await handler(
      request(path, {
        method,
        token,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, body: await json(res) };
  }

  it("need the settings scopes for the VAPID configuration", async () => {
    const res = await pushVapid.GET(
      request("/api/admin/push-notifications/vapid", {
        token: TEMPLATES_ONLY_ADMIN_TOKEN,
      }),
    );
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({ error: "insufficient_scope" });
    const { status } = await send(
      pushVapid.PUT,
      "/api/admin/push-notifications/vapid",
      "PUT",
      { keys: { action: "generate" } },
      USER_TOKEN,
    );
    expect(status).toBe(403);
  });

  it("refuse a VAPID update that changes nothing, a bad subject or keys that do not match", async () => {
    const path = "/api/admin/push-notifications/vapid";
    expect((await send(pushVapid.PUT, path, "PUT", {})).body.error).toBe(
      "nothing_to_update",
    );
    expect(
      (await send(pushVapid.PUT, path, "PUT", { subject: "ops@example.com" }))
        .body.error,
    ).toBe("validation_error");
    const { generateVapidKeyPair } = await import("@/lib/web-push/vapid");
    const [a, b] = [await generateVapidKeyPair(), await generateVapidKeyPair()];
    const mismatched = await send(pushVapid.PUT, path, "PUT", {
      keys: {
        action: "import",
        public_key: a.publicKey,
        private_key: b.privateKey,
      },
    });
    expect(mismatched.status).toBe(400);
    expect(mismatched.body.error).toBe("invalid_vapid_keys");
  });

  it("refuse device endpoints that are not a public https push service", async () => {
    const keys = {
      p256dh: "BNbxGYNMhEIi9zrneh7mqV4oUanjLUK3m-mYZBc62frMKrEoMk88r3Lk596T0ck9xlT-aok0d4o5DXRYUHAaE5o",
      auth: "tBHItJI5svbpez7KI4CCXg",
    };
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://127.0.0.1/push",
      "https://[::1]/push",
      "https://localhost/push",
      "https://metadata.internal/push",
    ]) {
      const { status, body } = await send(
        pushSubscriptions.POST,
        "/api/admin/push-notifications/subscriptions",
        "POST",
        { endpoint, keys },
      );
      expect(status, endpoint).toBe(400);
      expect(body.error).toBe("validation_error");
    }
  });

  it("refuse subscription keys that are not a P-256 key and a 16-byte secret", async () => {
    const { status, body } = await send(
      pushSubscriptions.POST,
      "/api/admin/push-notifications/subscriptions",
      "POST",
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/abc",
        keys: { p256dh: "AAAA", auth: "AAAA" },
      },
    );
    expect(status).toBe(400);
    expect(body.error).toBe("invalid_subscription_keys");
  });

  it("refuse preferences that change nothing or are not a known frequency", async () => {
    const path = "/api/admin/push-notifications/preferences";
    expect(
      (await send(pushPreferences.PATCH, path, "PATCH", {})).body.error,
    ).toBe("nothing_to_update");
    expect(
      (
        await send(pushPreferences.PATCH, path, "PATCH", {
          mailing_list_joins: { frequency: "every-minute" },
        })
      ).body.error,
    ).toBe("validation_error");
  });

  it("need the notifications scope for devices and test notifications", async () => {
    const list = await pushSubscriptions.GET(
      request("/api/admin/push-notifications/subscriptions", {
        token: UNSCOPED_ADMIN_TOKEN,
      }),
    );
    expect(list.status).toBe(403);
    const { status } = await send(
      pushTest.POST,
      "/api/admin/push-notifications/test",
      "POST",
      {},
      TEMPLATES_ONLY_ADMIN_TOKEN,
    );
    expect(status).toBe(403);
  });
});

describe("one-click unsubscribe links", () => {
  it("refuse a malformed token before any lookup, with no credentials needed", async () => {
    for (const token of ["", "short", "a".repeat(44), `${"a".repeat(42)}=`]) {
      const res = await oneClickUnsubscribe.POST(
        request(
          `/api/mailing-lists/unsubscribe/one-click?token=${encodeURIComponent(token)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: "List-Unsubscribe=One-Click",
          },
        ),
      );
      expect(res.status, token).toBe(400);
    }
  });
});

describe("member re-confirmation", () => {
  const LIST_ID = "6f9d2a1e-3b4c-4d5e-8f60-718293a4b5c6";

  async function post(body: unknown, token: string | null = ADMIN_TOKEN) {
    const res = await reconfirm.POST(
      request("/api/mailing-lists/reconfirm", {
        method: "POST",
        ...(token === null ? {} : { token }),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, body: await json(res) };
  }

  it("is admin-only", async () => {
    expect((await post({ mailing_list_id: LIST_ID }, USER_TOKEN)).status).toBe(403);
    expect((await post({ mailing_list_id: LIST_ID }, null)).status).toBe(401);
  });

  it("refuses API keys", async () => {
    const { status } = await post({ mailing_list_id: LIST_ID }, VALID_API_KEY);
    expect(status).toBe(401);
  });

  it("validates the body", async () => {
    const { status, body } = await post({ mailing_list_id: "not-a-uuid" });
    expect(status).toBe(400);
    expect(body.error).toBe("validation_error");
  });
});

describe("multipart uploads", () => {
  async function upload(form: FormData, assetKind = "logo") {
    return await adminBranding.PUT(
      request(`/api/admin/branding/${assetKind}`, {
        method: "PUT",
        token: ADMIN_TOKEN,
        body: form,
      }),
    );
  }

  it("reach the handler with the body unread", async () => {
    const form = new FormData();
    form.set("not-file", "x");
    const res = await upload(form);
    expect(res.status).toBe(400);
    expect(await json(res)).toMatchObject({
      message: "Expected multipart form data with a 'file' field.",
    });
  });

  it("keep the handler's own file checks", async () => {
    const form = new FormData();
    form.set("file", new File(["hello"], "logo.txt", { type: "text/plain" }));
    const res = await upload(form);
    expect(res.status).toBe(400);
    expect((await json(res)).message).toStartWith("Unsupported image type");
  });

  it("reject an unknown asset kind", async () => {
    const res = await upload(new FormData(), "banner");
    expect(res.status).toBe(400);
    expect(await json(res)).toMatchObject({ error: "validation_error" });
  });
});

describe("API-key-or-admin operations", () => {
  it("serve a valid API key", async () => {
    const res = await templates.GET(
      request("/api/templates", { token: VALID_API_KEY }),
    );
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ success: true });
  });

  it("refuse an unknown or revoked API key", async () => {
    const res = await templates.GET(
      request("/api/templates", { token: "svlts_mail_pk_unknown" }),
    );
    expect(res.status).toBe(401);
    expect(await json(res)).toMatchObject({
      error: "invalid_api_key",
      message: "Invalid or revoked API key.",
    });
  });

  it("serve an admin's access token", async () => {
    const res = await templates.GET(
      request("/api/templates", { token: ADMIN_TOKEN }),
    );
    expect(res.status).toBe(200);
  });

  it("refuse a non-admin user's access token", async () => {
    const res = await templates.GET(
      request("/api/templates", { token: USER_TOKEN }),
    );
    expect(res.status).toBe(403);
  });
});

describe("apiKeyIdOf", () => {
  const principal = (overrides: Record<string, unknown>) => ({
    scheme: accessTokenBearerScheme.name,
    user: null,
    isAdmin: false,
    scope: null,
    ...overrides,
  });

  it("returns the key ID for API-key callers", () => {
    expect(
      apiKeyIdOf(
        principal({ scheme: mailApiKeyScheme.name, clientId: VALID_API_KEY_ID }),
      ),
    ).toBe(VALID_API_KEY_ID);
  });

  it("returns null (scopes bypassed) only for admins", () => {
    expect(apiKeyIdOf(principal({ isAdmin: true }))).toBeNull();
  });

  it("refuses a non-admin access token instead of bypassing scopes", () => {
    expect(() => apiKeyIdOf(principal({ isAdmin: false }))).toThrow(
      "Administrator access required",
    );
  });

  it("refuses an API-key principal without a key ID", () => {
    expect(() =>
      apiKeyIdOf(principal({ scheme: mailApiKeyScheme.name })),
    ).toThrow("Invalid or revoked API key.");
  });
});

describe("public operations", () => {
  it("accept unlabelled JSON bodies and validate them", async () => {
    // What `fetch(url, { body: JSON.stringify(...) })` sends without an
    // explicit Content-Type header.
    const res = await unsubscribe.POST(
      request("/api/mailing-lists/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ email: "not-an-email" }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await json(res)).toMatchObject({
      success: false,
      error: "validation_error",
    });
  });

  it("answer CORS preflights for cross-origin routes", async () => {
    const res = await join.OPTIONS(
      request("/api/mailing-lists/join", {
        method: "OPTIONS",
        headers: { Origin: ALLOWED_ORIGIN },
      }),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      ALLOWED_ORIGIN,
    );
  });

  it("add CORS headers to cross-origin responses", async () => {
    const res = await join.POST(
      request("/api/mailing-lists/join", {
        method: "POST",
        headers: { Origin: ALLOWED_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      ALLOWED_ORIGIN,
    );
  });
});

describe("serveOperations", () => {
  it("serves the OpenAPI document", async () => {
    const res = await openApiJson.GET(request("/api/openapi.json"));
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ openapi: "3.1.0" });
  });

  it("refuses an operation exported under the wrong method", () => {
    expect(() => serveOperations({ GET: sendEmail })).toThrow(TypeError);
  });
});
