import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { OperationError } from "@schemavaults/openapi-operations";
import {
  createMailServerMcpServer,
  createMcpApp,
  type McpToolDataSources,
} from "../server";
import { MCP_TOOL_CATALOG } from "../tool-catalog";
import type {
  McpMailingListReader,
  WithMailingListReader,
} from "../mailing-list-tools";
import { resolveMailingListMembership } from "@/lib/mail-db/mailing-list-membership";
import type { MailingListDefinition } from "@/lib/mailing-list-definition";
import type { SubscriberMembership } from "@/lib/mail-db";

// Exercises the /mcp endpoint end to end: Origin validation, the admin-only
// bearer-token requirement, each tool's API scope, and the mailing list
// tools over both protocol eras (the v2 client speaks 2026-07-28; the raw
// requests are a 2025-era client's). Credential resolvers and the database
// are injected fakes. The other tools' own tests: ./mcp-read-tools.test.ts.

const ORIGIN = "https://mail.acme.test";
const MCP_URL = `${ORIGIN}/mcp`;
const METADATA_URL = `${ORIGIN}/.well-known/oauth-protected-resource`;
/** An admin's token granted every MCP tool's scope. */
const ADMIN_TOKEN = "admin-access-token";
/** An admin's token granted no API scope at all. */
const UNSCOPED_ADMIN_TOKEN = "unscoped-admin-access-token";
/** An admin's token granted `mail:mailing-lists.read` only. */
const LISTS_ONLY_ADMIN_TOKEN = "lists-only-admin-access-token";
const USER_TOKEN = "non-admin-access-token";
/** An admin's token granted exactly `scopes` (see the resolver below). */
const scopedToken = (scopes: readonly string[]) => `scoped:${scopes.join(",")}`;
/** Every MCP tool's scope, in MCP_TOOL_CATALOG order. */
const MCP_SCOPES =
  "mail:mailing-lists.read mail:subscribers.read mail:templates.read mail:test-emails.read mail:transports.read mail:send";
const API_KEY = "svlts_mail_pk_some-api-key";

const NEWSLETTER = "11111111-1111-4111-8111-111111111111";
const BETA = "22222222-2222-4222-8222-222222222222";
const EMPTY = "33333333-3333-4333-8333-333333333333";

function list(
  mailing_list_id: string,
  name: string,
  isPublic: boolean,
): MailingListDefinition {
  return {
    mailing_list_id,
    name,
    description: `${name} list`,
    public: isPublic,
    created_at: Date.UTC(2026, 0, 1),
  };
}

const LISTS = [
  list(NEWSLETTER, "Newsletter", true),
  list(BETA, "Beta testers", false),
  list(EMPTY, "Empty", true),
];
const SUBSCRIBERS = [
  { mailing_list_id: NEWSLETTER, email: "alice@example.com", subscribe_time: 1000 },
  // Bob confirmed by double opt-in, so he has a consent record.
  { mailing_list_id: NEWSLETTER, email: "bob@example.com", subscribe_time: 2000, consent_confirmed_at: 2500 },
  { mailing_list_id: NEWSLETTER, email: "carol@example.com", subscribe_time: 3000 },
  { mailing_list_id: BETA, email: "Alice@Example.com", subscribe_time: 1500 },
];
const UNSUBSCRIBES = [
  { mailing_list_id: NEWSLETTER, email: "carol@example.com", unsubscribe_time: 4000 },
];

function membershipOf(mailing_list_id: string) {
  return resolveMailingListMembership(
    SUBSCRIBERS.filter((s) => s.mailing_list_id === mailing_list_id),
    UNSUBSCRIBES.filter((u) => u.mailing_list_id === mailing_list_id),
  );
}

const fakeReader: McpMailingListReader = {
  listMailingLists: async () => LISTS,
  getMailingListMembership: async (id) => membershipOf(id),
  listMailingListMemberships: async () =>
    new Map(
      [...new Set(SUBSCRIBERS.map((s) => s.mailing_list_id))].map((id) => [
        id,
        membershipOf(id),
      ]),
    ),
  listSubscriberMemberships: async (email) => {
    const found: SubscriberMembership[] = [];
    for (const { mailing_list_id } of LISTS) {
      const { members, unsubscribed } = membershipOf(mailing_list_id);
      for (const m of members) {
        if (m.email.toLowerCase() === email.toLowerCase()) {
          found.push({ mailing_list_id, email: m.email, status: "active", subscribe_time: m.subscribe_time, unsubscribe_time: null });
        }
      }
      for (const u of unsubscribed) {
        if (u.email.toLowerCase() === email.toLowerCase()) {
          found.push({ mailing_list_id, email: u.email, status: "unsubscribed", subscribe_time: u.subscribe_time, unsubscribe_time: u.unsubscribe_time });
        }
      }
    }
    return found.sort((a, b) => a.subscribe_time - b.subscribe_time);
  },
};

let readerFails = false;
const withReader: WithMailingListReader = async (read) => {
  if (readerFails) {
    throw new Error("connect ECONNREFUSED db.internal.example:5432");
  }
  return await read(fakeReader);
};

function bearer(req: Request): string | null {
  const header = req.headers.get("authorization");
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
}

const principal = (
  scheme: string,
  admin: boolean,
  scope: string | null = MCP_SCOPES,
) => ({
  scheme,
  user: { uid: "8d7f6e5c-4b3a-4291-8f7e-6d5c4b3a2910", admin } as never,
  isAdmin: admin,
  scope,
  clientId: "dynamic-client-123",
});

/** Arguments each tool accepts (its scope is what these tests are about). */
const TOOL_ARGUMENTS: Record<string, Record<string, unknown>> = {
  list_mailing_lists: {},
  list_mailing_list_members: { mailing_list_id: NEWSLETTER },
  find_subscriber_memberships: { email: "alice@example.com" },
  list_email_templates: {},
  render_email_template: { template_id: "password-reset", format: "text" },
  list_test_emails: {},
  read_test_email: { test_email_id: "44444444-4444-4444-8444-444444444444" },
  list_mail_transports: {},
  send_email: {
    user_approved: true,
    to: ["alice@example.com"],
    subject: "Hello",
    text: "Hello Alice",
    html: "<p>Hello Alice</p>",
  },
};

/** Sends nothing: send_email's own tests are ./mcp-send-email-tool.test.ts. */
const fakeEmailSender: McpToolDataSources["emailSender"] = {
  prepare: async (body) => ({
    body,
    apiKeyId: null,
    dryRun: false,
    transportId: "test-database-transport",
    from: "Acme <noreply@acme.test>",
    to: body.to,
    mailingListId: null,
    mailingList: null,
  }),
  send: async () => {},
};

const DATA_SOURCES: McpToolDataSources = {
  withMailingListReader: withReader,
  withTestEmailReader: async (read) =>
    await read({ listEmails: async () => [], getEmail: async () => null }),
  loadTransportStatuses: async () => [],
  emailSender: fakeEmailSender,
};

const app = createMcpApp({
  ...DATA_SOURCES,
  authResolvers: {
    "schemavaults-access-token": async (c, scheme) => {
      const token = bearer(c.req.raw);
      if (token === null) return null;
      if (token === ADMIN_TOKEN) return principal(scheme.name, true);
      if (token === UNSCOPED_ADMIN_TOKEN) {
        return principal(scheme.name, true, null);
      }
      if (token === LISTS_ONLY_ADMIN_TOKEN) {
        return principal(scheme.name, true, "mail:mailing-lists.read");
      }
      if (token.startsWith("scoped:")) {
        const scopes = token.slice("scoped:".length).split(",").join(" ");
        return principal(scheme.name, true, scopes);
      }
      if (token === USER_TOKEN) return principal(scheme.name, false);
      throw new OperationError(
        401,
        { error: "invalid_token", message: "The access token is invalid or has expired" },
        { "WWW-Authenticate": 'Bearer realm="schemavaults", error="invalid_token"' },
      );
    },
    // An admin's browser session cookie: the MCP endpoint must never use it.
    "schemavaults-access-token-cookie": async (_c, scheme) =>
      principal(scheme.name, true),
    // API keys only send mail: the MCP endpoint must never accept one.
    "mail-server-api-key": async (_c, scheme) => principal(scheme.name, true),
  },
});

const fetchApp = async (input: string | URL | Request, init?: RequestInit) =>
  await app.fetch(new Request(input, init));

const originalResourceUrl = process.env.SCHEMAVAULTS_RESOURCE_URL;
beforeEach(() => {
  process.env.SCHEMAVAULTS_RESOURCE_URL = ORIGIN;
  readerFails = false;
});
afterEach(() => {
  delete process.env.SCHEMAVAULTS_RESOURCE_URL;
});
afterAll(() => {
  if (originalResourceUrl !== undefined) {
    process.env.SCHEMAVAULTS_RESOURCE_URL = originalResourceUrl;
  }
});

/** A 2025-era JSON-RPC POST, as pre-2026 MCP clients send it. */
function legacyPost(
  body: unknown,
  headers: Record<string, string> = { Authorization: `Bearer ${ADMIN_TOKEN}` },
): Request {
  return new Request(MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "legacy-test-client", version: "1.0.0" },
  },
};

/** Reads a JSON-RPC response from a JSON or SSE body. */
async function jsonRpcResult(response: Response): Promise<any> {
  const text = await response.text();
  const json = response.headers.get("content-type")?.includes("text/event-stream")
    ? text
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice("data: ".length))
        .join("")
    : text;
  return JSON.parse(json);
}

describe("/mcp authentication", () => {
  test("without a token: 401 pointing at the protected resource metadata", async () => {
    const response = await app.fetch(legacyPost(INITIALIZE, {}));
    expect(response.status).toBe(401);
    const challenge = response.headers.get("WWW-Authenticate") ?? "";
    expect(challenge.startsWith("Bearer ")).toBe(true);
    expect(challenge).toContain(`resource_metadata="${METADATA_URL}"`);
    // What MCP clients ask for at sign-in: every tool's scope.
    expect(challenge).toContain(`scope="${MCP_SCOPES}"`);
    expect(await response.json()).toMatchObject({ success: false, error: "unauthorized" });
  });

  test("an unauthenticated GET also starts discovery", async () => {
    const response = await app.fetch(new Request(MCP_URL));
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain("resource_metadata=");
  });

  test("an invalid token: 401 invalid_token, keeping the metadata pointer", async () => {
    const response = await app.fetch(
      legacyPost(INITIALIZE, { Authorization: "Bearer expired-token" }),
    );
    expect(response.status).toBe(401);
    const challenge = response.headers.get("WWW-Authenticate") ?? "";
    expect(challenge).toContain('error="invalid_token"');
    expect(challenge).toContain(`resource_metadata="${METADATA_URL}"`);
  });

  test("a non-admin's token: 403", async () => {
    const response = await app.fetch(
      legacyPost(INITIALIZE, { Authorization: `Bearer ${USER_TOKEN}` }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "forbidden" });
  });

  test("the admin session cookie is not accepted", async () => {
    const response = await app.fetch(
      legacyPost(INITIALIZE, { Cookie: "access_token_schemavaults-mail=x" }),
    );
    expect(response.status).toBe(401);
  });

  test("a mail-server API key is not accepted", async () => {
    const response = await app.fetch(
      legacyPost(INITIALIZE, { Authorization: `Bearer ${API_KEY}` }),
    );
    expect(response.status).toBe(401);
  });

  test("omits resource_metadata while SCHEMAVAULTS_RESOURCE_URL is unset", async () => {
    delete process.env.SCHEMAVAULTS_RESOURCE_URL;
    const response = await app.fetch(legacyPost(INITIALIZE, {}));
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).not.toContain("resource_metadata");
  });

  test("refuses a foreign browser Origin before authenticating", async () => {
    const response = await app.fetch(
      legacyPost(INITIALIZE, {
        Authorization: `Bearer ${ADMIN_TOKEN}`,
        Origin: "https://evil.example",
      }),
    );
    expect(response.status).toBe(403);
  });

  test("accepts this server's own Origin", async () => {
    const response = await app.fetch(
      legacyPost(INITIALIZE, {
        Authorization: `Bearer ${ADMIN_TOKEN}`,
        Origin: ORIGIN,
      }),
    );
    expect(response.status).toBe(200);
  });
});

/** A 2025-era `tools/call` POST with `token`. */
function legacyToolCall(name: string, args: Record<string, unknown>, token: string): Request {
  return legacyPost(
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } },
    { Authorization: `Bearer ${token}`, "MCP-Protocol-Version": "2025-06-18" },
  );
}

describe("/mcp API scopes", () => {
  test("a token without a tool's scope may still connect and list every tool", async () => {
    const init = await app.fetch(
      legacyPost(INITIALIZE, { Authorization: `Bearer ${UNSCOPED_ADMIN_TOKEN}` }),
    );
    expect(init.status).toBe(200);

    const list = await jsonRpcResult(
      await app.fetch(
        legacyPost(
          { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
          {
            Authorization: `Bearer ${UNSCOPED_ADMIN_TOKEN}`,
            "MCP-Protocol-Version": "2025-06-18",
          },
        ),
      ),
    );
    expect(list.result.tools).toHaveLength(MCP_TOOL_CATALOG.length);
  });

  test("calling a tool without its scope is a 403 insufficient_scope challenge", async () => {
    const response = await app.fetch(
      legacyToolCall(
        "list_mailing_list_members",
        { mailing_list_id: NEWSLETTER },
        UNSCOPED_ADMIN_TOKEN,
      ),
    );
    expect(response.status).toBe(403);
    const challenge = response.headers.get("WWW-Authenticate") ?? "";
    expect(challenge.startsWith("Bearer ")).toBe(true);
    expect(challenge).toContain('error="insufficient_scope"');
    expect(challenge).toContain('scope="mail:subscribers.read"');
    expect(challenge).toContain(`resource_metadata="${METADATA_URL}"`);
  });

  test("each tool requires its own scope", async () => {
    const lists = await app.fetch(
      legacyToolCall("list_mailing_lists", {}, LISTS_ONLY_ADMIN_TOKEN),
    );
    expect(lists.status).toBe(200);
    expect((await jsonRpcResult(lists)).result.isError).toBeFalsy();

    for (const [name, args] of [
      ["list_mailing_list_members", { mailing_list_id: NEWSLETTER }],
      ["find_subscriber_memberships", { email: "alice@example.com" }],
    ] as const) {
      const response = await app.fetch(
        legacyToolCall(name, args, LISTS_ONLY_ADMIN_TOKEN),
      );
      expect(response.status, name).toBe(403);
      expect(response.headers.get("WWW-Authenticate"), name).toContain(
        'scope="mail:subscribers.read"',
      );
    }
  });

  test("every tool is refused to a token holding every other tool's scope", async () => {
    expect(Object.keys(TOOL_ARGUMENTS).sort()).toEqual(
      MCP_TOOL_CATALOG.map((tool) => tool.name).sort(),
    );
    for (const { name, scope } of MCP_TOOL_CATALOG) {
      const args = TOOL_ARGUMENTS[name] ?? {};
      const others = MCP_SCOPES.split(" ").filter((s) => s !== scope.scope);
      const allowed = await app.fetch(
        legacyToolCall(name, args, scopedToken(MCP_SCOPES.split(" "))),
      );
      expect(allowed.status, name).toBe(200);

      const refused = await app.fetch(legacyToolCall(name, args, scopedToken(others)));
      expect(refused.status, name).toBe(403);
      expect(refused.headers.get("WWW-Authenticate"), name).toContain(
        `scope="${scope.scope}"`,
      );
    }
  });

  test("a 2026-07-28 client gets the same challenge", async () => {
    const client = new Client(
      { name: "mcp-server-test", version: "1.0.0" },
      { versionNegotiation: { mode: { pin: "2026-07-28" } } } as ConstructorParameters<typeof Client>[1],
    );
    await client.connect(
      new StreamableHTTPClientTransport(new URL(MCP_URL), {
        fetch: fetchApp,
        requestInit: { headers: { Authorization: `Bearer ${LISTS_ONLY_ADMIN_TOKEN}` } },
      }),
    );
    try {
      const lists = await client.callTool({ name: "list_mailing_lists", arguments: {} });
      expect(lists.isError).toBeFalsy();
      await expect(
        client.callTool({
          name: "find_subscriber_memberships",
          arguments: { email: "alice@example.com" },
        }),
      ).rejects.toMatchObject({ requiredScope: "mail:subscribers.read" });
    } finally {
      await client.close();
    }
  });

  test("the tools themselves fail closed without a verified token", async () => {
    // No HTTP layer, so no authInfo: the SDK's challenge leaves such a call
    // to the authentication gate, and the tool must refuse it on its own.
    const server = createMailServerMcpServer(DATA_SOURCES);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "mcp-server-test", version: "1.0.0" });
    await client.connect(clientTransport);
    try {
      for (const { name } of MCP_TOOL_CATALOG) {
        const result = await client.callTool({
          name,
          arguments: TOOL_ARGUMENTS[name],
        });
        expect(result.isError, name).toBe(true);
        expect(JSON.stringify(result.content), name).toContain("requires the 'mail:");
      }
    } finally {
      await client.close();
      await server.close();
    }
  });
});

describe("/mcp for a 2025-era client", () => {
  test("initialize, then call a tool statelessly", async () => {
    const init = await jsonRpcResult(await app.fetch(legacyPost(INITIALIZE)));
    expect(init.result.serverInfo).toMatchObject({ name: "mail-server" });
    expect(init.result.capabilities.tools).toBeDefined();
    expect(init.result.instructions).toContain("list_mailing_lists");

    const call = await jsonRpcResult(
      await app.fetch(
        legacyPost(
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name: "list_mailing_list_members",
              arguments: { mailing_list_id: NEWSLETTER },
            },
          },
          {
            Authorization: `Bearer ${ADMIN_TOKEN}`,
            "MCP-Protocol-Version": "2025-06-18",
          },
        ),
      ),
    );
    expect(call.result.isError).toBeFalsy();
    expect(
      call.result.structuredContent.subscribers.map((s: { email: string }) => s.email),
    ).toEqual(["bob@example.com", "alice@example.com"]);
  });
});

// The same tools over both eras the endpoint serves: a 2026-07-28 client
// (per-request envelopes) and a 2025-era client (the `initialize` handshake,
// served by the SDK's stateless legacy fallback).
const ERAS = [
  { era: "2026-07-28", negotiated: "2026-07-28", options: { versionNegotiation: { mode: { pin: "2026-07-28" } } } },
  { era: "2025 (legacy)", negotiated: "2025-11-25", options: {} },
] as const;

describe.each(ERAS)("/mcp tools, $era client", ({ negotiated, options }) => {
  let client: Client;

  beforeEach(async () => {
    client = new Client(
      { name: "mcp-server-test", version: "1.0.0" },
      options as ConstructorParameters<typeof Client>[1],
    );
    await client.connect(
      new StreamableHTTPClientTransport(new URL(MCP_URL), {
        fetch: fetchApp,
        requestInit: { headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } },
      }),
    );
  });

  afterEach(async () => {
    await client.close();
  });

  test("negotiates the expected protocol revision", () => {
    expect(client.getNegotiatedProtocolVersion()).toBe(negotiated);
    expect(client.getServerVersion()).toMatchObject({ name: "mail-server" });
  });

  test("lists nine tools, all on /admin/mcp, all read-only but send_email", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "find_subscriber_memberships",
      "list_email_templates",
      "list_mail_transports",
      "list_mailing_list_members",
      "list_mailing_lists",
      "list_test_emails",
      "read_test_email",
      "render_email_template",
      "send_email",
    ]);
    expect(MCP_TOOL_CATALOG.map((tool) => tool.name).sort()).toEqual(
      tools.map((tool) => tool.name).sort(),
    );
    for (const tool of tools) {
      const sends = tool.name === "send_email";
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(!sends);
      expect(tool.annotations?.destructiveHint, tool.name).toBe(sends);
      expect(tool.outputSchema).toBeDefined();
    }
  });

  test("list_mailing_lists counts active members and unsubscribes", async () => {
    const result = await client.callTool({ name: "list_mailing_lists", arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      mailing_lists: [
        {
          mailing_list_id: BETA,
          name: "Beta testers",
          description: "Beta testers list",
          public: false,
          created_at: "2026-01-01T00:00:00.000Z",
          member_count: 1,
          unsubscribed_count: 0,
        },
        {
          mailing_list_id: EMPTY,
          name: "Empty",
          description: "Empty list",
          public: true,
          created_at: "2026-01-01T00:00:00.000Z",
          member_count: 0,
          unsubscribed_count: 0,
        },
        {
          mailing_list_id: NEWSLETTER,
          name: "Newsletter",
          description: "Newsletter list",
          public: true,
          created_at: "2026-01-01T00:00:00.000Z",
          member_count: 2,
          unsubscribed_count: 1,
        },
      ],
    });
  });

  test("list_mailing_list_members lists who a send reaches by default", async () => {
    const result = await client.callTool({
      name: "list_mailing_list_members",
      arguments: { mailing_list_id: NEWSLETTER },
    });
    expect(result.structuredContent).toEqual({
      mailing_list: { mailing_list_id: NEWSLETTER, name: "Newsletter", public: true },
      status: "active",
      member_count: 2,
      unsubscribed_count: 1,
      total: 2,
      offset: 0,
      next_offset: null,
      subscribers: [
        {
          email: "bob@example.com",
          status: "active",
          subscribed_at: "1970-01-01T00:00:02.000Z",
          unsubscribed_at: null,
          consent_confirmed_at: "1970-01-01T00:00:02.500Z",
        },
        {
          email: "alice@example.com",
          status: "active",
          subscribed_at: "1970-01-01T00:00:01.000Z",
          unsubscribed_at: null,
          consent_confirmed_at: null,
        },
      ],
    });
  });

  test("list_mailing_list_members pages through everyone with status all", async () => {
    const first = await client.callTool({
      name: "list_mailing_list_members",
      arguments: { mailing_list_id: NEWSLETTER, status: "all", limit: 2 },
    });
    const firstPage = first.structuredContent as any;
    expect(firstPage.total).toBe(3);
    expect(firstPage.next_offset).toBe(2);
    expect(firstPage.subscribers.map((s: any) => s.status)).toEqual(["active", "active"]);

    const second = await client.callTool({
      name: "list_mailing_list_members",
      arguments: { mailing_list_id: NEWSLETTER, status: "all", limit: 2, offset: 2 },
    });
    const secondPage = second.structuredContent as any;
    expect(secondPage.next_offset).toBeNull();
    expect(secondPage.subscribers).toEqual([
      {
        email: "carol@example.com",
        status: "unsubscribed",
        subscribed_at: "1970-01-01T00:00:03.000Z",
        unsubscribed_at: "1970-01-01T00:00:04.000Z",
        consent_confirmed_at: null,
      },
    ]);
  });

  test("list_mailing_list_members reports an unknown list as a tool error", async () => {
    const result = await client.callTool({
      name: "list_mailing_list_members",
      arguments: { mailing_list_id: "44444444-4444-4444-8444-444444444444" },
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("list_mailing_lists");
  });

  test("list_mailing_list_members accepts the admin list's nil UUID", async () => {
    const result = await client.callTool({
      name: "list_mailing_list_members",
      arguments: { mailing_list_id: "00000000-0000-0000-0000-000000000000" },
    });
    // Not an input validation error: the (absent) list is looked up.
    expect(JSON.stringify(result.content)).toContain("No mailing list has the ID");
  });

  test("list_mailing_list_members rejects a page size over the maximum", async () => {
    const result = await client
      .callTool({
        name: "list_mailing_list_members",
        arguments: { mailing_list_id: NEWSLETTER, limit: 10_000 },
      })
      .catch((e: unknown) => ({ isError: true, content: [{ type: "text", text: String(e) }] }));
    expect(result.isError).toBe(true);
  });

  test("find_subscriber_memberships matches the address case-insensitively", async () => {
    const result = await client.callTool({
      name: "find_subscriber_memberships",
      arguments: { email: "ALICE@example.com" },
    });
    expect(result.structuredContent).toEqual({
      email: "ALICE@example.com",
      active_list_count: 2,
      memberships: [
        {
          mailing_list_id: NEWSLETTER,
          mailing_list_name: "Newsletter",
          public: true,
          status: "active",
          subscribed_at: "1970-01-01T00:00:01.000Z",
          unsubscribed_at: null,
        },
        {
          mailing_list_id: BETA,
          mailing_list_name: "Beta testers",
          public: false,
          status: "active",
          subscribed_at: "1970-01-01T00:00:01.500Z",
          unsubscribed_at: null,
        },
      ],
    });
  });

  test("find_subscriber_memberships reports unsubscribes and unknown addresses", async () => {
    const carol = await client.callTool({
      name: "find_subscriber_memberships",
      arguments: { email: "carol@example.com" },
    });
    expect(carol.structuredContent).toMatchObject({
      active_list_count: 0,
      memberships: [{ mailing_list_id: NEWSLETTER, status: "unsubscribed" }],
    });

    const stranger = await client.callTool({
      name: "find_subscriber_memberships",
      arguments: { email: "nobody@example.com" },
    });
    expect(stranger.structuredContent).toEqual({
      email: "nobody@example.com",
      active_list_count: 0,
      memberships: [],
    });
  });

  test("a database failure is a generic tool error that leaks no details", async () => {
    readerFails = true;
    const originalConsoleError = console.error;
    console.error = () => {};
    try {
      const result = await client.callTool({ name: "list_mailing_lists", arguments: {} });
      expect(result.isError).toBe(true);
      const text = JSON.stringify(result.content);
      expect(text).toContain("Failed to read mailing lists");
      expect(text).not.toContain("ECONNREFUSED");
    } finally {
      console.error = originalConsoleError;
    }
  });
});
