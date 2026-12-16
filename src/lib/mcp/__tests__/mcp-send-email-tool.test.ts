import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { OperationError } from "@schemavaults/openapi-operations";
import { createMcpApp } from "../server";
import type { McpEmailSender } from "../send-email-tools";
import type { WithMailingListReader } from "../mailing-list-tools";
import type { DispatchResult, PreparedSend } from "@/lib/send-request";
import type { MailTransportKind } from "@/lib/mail-transport";
import type { SendEmailRequestBody } from "@/app/api/send/send-email-request-body-schema";
import { badRequest } from "@/lib/api/errors";

// The send_email tool: what it sends (through an injected fake sender), and
// that the user is asked first. A 2026-07-28 client that declares form
// elicitation is asked by the server to have its user confirm the exact
// email, and nothing is sent unless they accept; other clients rely on the
// agent's `user_approved`. The endpoint's auth and scope gates are covered
// by ./mcp-server.test.ts.

const ORIGIN = "https://mail.acme.test";
const MCP_URL = `${ORIGIN}/mcp`;
const SEND_TOKEN = "send-admin-access-token";
const ADMIN_UID = "8d7f6e5c-4b3a-4291-8f7e-6d5c4b3a2910";
const CLIENT_ID = "dynamic-client-123";
const NEWSLETTER = "11111111-1111-4111-8111-111111111111";
const DEFAULT_SENDER = "Acme <noreply@acme.test>";

let listMembers: string[];
let prepareError: unknown;
let sendError: unknown;
let sendResult: DispatchResult | undefined;
let prepareCalls: SendEmailRequestBody[];
let sends: { prepared: PreparedSend; caller: { uid: string | null; clientId: string } }[];

const sender: McpEmailSender = {
  prepare: async (body) => {
    prepareCalls.push(body);
    if (prepareError !== null) throw prepareError;
    const toList = body.to === NEWSLETTER;
    return {
      body,
      apiKeyId: null,
      dryRun: false,
      transportId: (body.transport ?? "test-database-transport") as MailTransportKind,
      from: body.from ?? DEFAULT_SENDER,
      to: toList ? [...listMembers] : body.to,
      mailingListId: toList ? NEWSLETTER : null,
      mailingList: toList
        ? {
            mailing_list_id: NEWSLETTER,
            name: "Newsletter",
            public: true,
            senderIdentification: {
              sender_business_name: "Acme",
              sender_mailing_address: "1 Example Road",
              sender_contact: "hello@acme.test",
            },
            missingSenderIdentification: [],
          }
        : null,
    };
  },
  send: async (prepared, caller) => {
    if (sendError !== null) throw sendError;
    sends.push({ prepared, caller });
    return sendResult;
  },
};

const withMailingListReader: WithMailingListReader = async (read) =>
  await read({
    listMailingLists: async () => [
      {
        mailing_list_id: NEWSLETTER,
        name: "Newsletter",
        description: "News",
        public: true,
        created_at: 0,
      },
    ],
    getMailingListMembership: async () => {
      throw new Error("not used");
    },
    listMailingListMemberships: async () => {
      throw new Error("not used");
    },
    listSubscriberMemberships: async () => {
      throw new Error("not used");
    },
  });

const app = createMcpApp({
  withMailingListReader,
  withTestEmailReader: async (read) =>
    await read({ listEmails: async () => [], getEmail: async () => null }),
  loadTransportStatuses: async () => [],
  emailSender: sender,
  authResolvers: {
    "schemavaults-access-token": async (c, scheme) => {
      if (c.req.header("authorization") !== `Bearer ${SEND_TOKEN}`) return null;
      return {
        scheme: scheme.name,
        user: { uid: ADMIN_UID, admin: true } as never,
        isAdmin: true,
        scope: "mail:send mail:templates.read",
        clientId: CLIENT_ID,
      };
    },
    "schemavaults-access-token-cookie": async () => null,
    "mail-server-api-key": async () => null,
  },
});

beforeEach(() => {
  process.env.SCHEMAVAULTS_RESOURCE_URL = ORIGIN;
  listMembers = ["alice@example.com", "bob@example.com"];
  prepareError = null;
  sendResult = undefined;
  sendError = null;
  prepareCalls = [];
  sends = [];
});
afterEach(() => {
  delete process.env.SCHEMAVAULTS_RESOURCE_URL;
});

type ElicitAnswer =
  | { action: "accept"; content: Record<string, string | number | boolean | string[]> }
  | { action: "decline" | "cancel" };

interface Connected {
  client: Client;
  /** The confirmation messages the server asked the user, in order. */
  asked: string[];
  /** The confirmation forms' requested schemas, in order. */
  schemas: unknown[];
}

/**
 * A connected client: a 2026-07-28 one (declaring form elicitation, answered
 * by `answer`, when given) or a 2025-era one.
 */
async function connect(options: {
  era: "2026-07-28" | "legacy";
  answer?: (message: string, round: number) => ElicitAnswer;
}): Promise<Connected> {
  const asked: string[] = [];
  const schemas: unknown[] = [];
  const client = new Client(
    { name: "send-email-test", version: "1.0.0" },
    {
      ...(options.era === "2026-07-28"
        ? { versionNegotiation: { mode: { pin: "2026-07-28" } } }
        : {}),
      ...(options.answer === undefined
        ? {}
        : { capabilities: { elicitation: { form: {} } } }),
    } as ConstructorParameters<typeof Client>[1],
  );
  const answer = options.answer;
  if (answer !== undefined) {
    client.setRequestHandler("elicitation/create", async (request) => {
      const params = request.params as { message: string; requestedSchema?: unknown };
      asked.push(params.message);
      schemas.push(params.requestedSchema);
      return answer(params.message, asked.length);
    });
  }
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      fetch: async (input, init) => await app.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${SEND_TOKEN}` } },
    }),
  );
  return { client, asked, schemas };
}

const RAW_EMAIL = {
  user_approved: true,
  to: ["carol@example.com"],
  subject: "Quarterly update",
  text: "Hello Carol, here is the update.",
  html: "<p>Hello Carol, here is the update.</p>",
};

const accept = (): ElicitAnswer => ({ action: "accept", content: { confirm_send: true } });

async function callSend(client: Client, args: Record<string, unknown>) {
  return (await client.callTool({ name: "send_email", arguments: args })) as {
    isError?: boolean;
    content: { type: string; text: string }[];
    structuredContent?: Record<string, unknown>;
  };
}

const textOf = (r: { content: { text: string }[] }) =>
  r.content.map((c) => c.text).join("\n");

describe("send_email, a client that asks its user", () => {
  test("sends only after the user accepts the confirmation of the exact email", async () => {
    const { client, asked, schemas } = await connect({ era: "2026-07-28", answer: accept });
    try {
      const result = await callSend(client, { ...RAW_EMAIL, cc: ["dan@example.com"] });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toEqual({
        sent: true,
        recipient_count: 1,
        mailing_list_id: null,
        transport: "test-database-transport",
        confirmed_by: "user",
      });

      expect(asked).toHaveLength(1);
      const message = asked[0]!;
      expect(message).toContain("Nothing is sent unless you confirm.");
      expect(message).toContain(`From: ${DEFAULT_SENDER}`);
      expect(message).toContain("To: carol@example.com");
      expect(message).toContain("Cc: dan@example.com");
      expect(message).toContain("Subject: Quarterly update");
      expect(message).toContain("Hello Carol, here is the update.");
      expect(schemas[0]).toMatchObject({
        type: "object",
        properties: { confirm_send: { type: "boolean" } },
        required: ["confirm_send"],
      });

      expect(sends).toHaveLength(1);
      expect(sends[0]!.prepared.body).toMatchObject({
        to: ["carol@example.com"],
        cc: ["dan@example.com"],
        subject: "Quarterly update",
        message: { text: RAW_EMAIL.text, html: RAW_EMAIL.html },
      });
      // Attributed to the admin and the MCP client in the logs.
      expect(sends[0]!.caller).toEqual({ uid: ADMIN_UID, clientId: CLIENT_ID });
    } finally {
      await client.close();
    }
  });

  for (const [what, answer] of [
    ["declines", { action: "decline" }],
    ["cancels", { action: "cancel" }],
    ["accepts with the box unchecked", { action: "accept", content: { confirm_send: false } }],
    ["accepts without an answer", { action: "accept", content: {} }],
  ] as const) {
    test(`sends nothing when the user ${what}`, async () => {
      const { client, asked } = await connect({
        era: "2026-07-28",
        answer: () => answer as ElicitAnswer,
      });
      try {
        const result = await callSend(client, RAW_EMAIL);
        expect(result.isError).toBe(true);
        expect(textOf(result)).toContain("did not confirm sending this email");
        expect(asked).toHaveLength(1);
        expect(sends).toHaveLength(0);
      } finally {
        await client.close();
      }
    });
  }

  test("a mailing list is shown by name and member count", async () => {
    const { client, asked } = await connect({ era: "2026-07-28", answer: accept });
    try {
      const { to: _to, ...rest } = RAW_EMAIL;
      const result = await callSend(client, { ...rest, mailing_list_id: NEWSLETTER });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        recipient_count: 2,
        mailing_list_id: NEWSLETTER,
      });
      expect(asked[0]).toContain(
        "To: every active member of the mailing list 'Newsletter' (2 addresses)",
      );
      expect(sends[0]!.prepared.to).toEqual(["alice@example.com", "bob@example.com"]);
    } finally {
      await client.close();
    }
  });

  test("reports members whose email failed when the rest of a list send went out", async () => {
    sendResult = {
      mailingList: {
        mailing_list_id: NEWSLETTER,
        mailing_list_name: "Newsletter",
        dry_run: false,
        recipient_count: 2,
        delivered_count: 1,
        failed_count: 1,
        missing_sender_identification: [],
      },
    };
    const { client } = await connect({ era: "2026-07-28", answer: accept });
    try {
      const { to: _to, ...rest } = RAW_EMAIL;
      const result = await callSend(client, { ...rest, mailing_list_id: NEWSLETTER });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        recipient_count: 2,
        failed_count: 1,
      });
    } finally {
      await client.close();
    }
  });

  test("an answer only confirms the email it was given for", async () => {
    // The list gains a member between the question and the answer: the
    // accepted summary no longer describes the email, so the user is asked
    // again about the email as it now stands.
    const { client, asked } = await connect({
      era: "2026-07-28",
      answer: (_message, round) => {
        if (round === 1) listMembers.push("erin@example.com");
        return accept();
      },
    });
    try {
      const { to: _to, ...rest } = RAW_EMAIL;
      const result = await callSend(client, { ...rest, mailing_list_id: NEWSLETTER });
      expect(result.isError).toBeFalsy();
      expect(asked).toHaveLength(2);
      expect(asked[0]).toContain("(2 addresses)");
      expect(asked[1]).toContain("(3 addresses)");
      expect(sends).toHaveLength(1);
      expect(sends[0]!.prepared.to).toHaveLength(3);
    } finally {
      await client.close();
    }
  });

  test("a template is previewed as rendered, before the user is asked", async () => {
    const { client, asked } = await connect({ era: "2026-07-28", answer: accept });
    try {
      const result = await callSend(client, {
        user_approved: true,
        to: ["carol@example.com"],
        subject: "Reset your password",
        template_id: "password-reset",
        template_props: {
          resetLink: "https://auth.acme.test/reset?token=abc",
          expiresInMinutes: 15,
        },
      });
      expect(result.isError, textOf(result)).toBeFalsy();
      expect(asked[0]).toContain("Content: the template 'password-reset'");
      expect(asked[0]).toContain("https://auth.acme.test/reset?token=abc");
      expect(sends[0]!.prepared.body.message).toMatchObject({
        template_id: "password-reset",
      });
    } finally {
      await client.close();
    }
  });

  test("bad template props are a tool error, and the user is not asked", async () => {
    const { client, asked } = await connect({ era: "2026-07-28", answer: accept });
    try {
      const result = await callSend(client, {
        user_approved: true,
        to: ["carol@example.com"],
        subject: "Reset your password",
        template_id: "password-reset",
        template_props: { resetLink: 42 },
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("list_email_templates");
      expect(textOf(result)).toContain("Nothing was sent.");
      expect(asked).toHaveLength(0);
      expect(prepareCalls).toHaveLength(0);
      expect(sends).toHaveLength(0);
    } finally {
      await client.close();
    }
  });

  test("a send the server refuses is reported before the user is asked", async () => {
    prepareError = badRequest(
      "Mailing list has no active subscribers.",
      "empty_mailing_list",
    );
    const { client, asked } = await connect({ era: "2026-07-28", answer: accept });
    try {
      const { to: _to, ...rest } = RAW_EMAIL;
      const result = await callSend(client, { ...rest, mailing_list_id: NEWSLETTER });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        "Mailing list has no active subscribers. Nothing was sent.",
      );
      expect(asked).toHaveLength(0);
      expect(sends).toHaveLength(0);
    } finally {
      await client.close();
    }
  });
});

describe("send_email, a client that cannot ask its user", () => {
  for (const era of ["2026-07-28", "legacy"] as const) {
    test(`${era}: sends on the agent's user_approved, and says so`, async () => {
      const { client } = await connect({ era });
      try {
        const result = await callSend(client, RAW_EMAIL);
        expect(result.isError, textOf(result)).toBeFalsy();
        expect(result.structuredContent).toMatchObject({
          sent: true,
          confirmed_by: "agent",
        });
        expect(sends).toHaveLength(1);
      } finally {
        await client.close();
      }
    });
  }

  test("a 2025-era client is never asked, even when it declares elicitation", async () => {
    // Stateless serving has no channel back to a 2025-era client mid-call.
    const { client, asked } = await connect({ era: "legacy", answer: accept });
    try {
      const result = await callSend(client, RAW_EMAIL);
      expect(result.structuredContent).toMatchObject({ confirmed_by: "agent" });
      expect(asked).toHaveLength(0);
    } finally {
      await client.close();
    }
  });
});

describe("send_email input", () => {
  let connected: Connected;
  beforeEach(async () => {
    connected = await connect({ era: "2026-07-28", answer: accept });
  });
  afterEach(async () => {
    await connected.client.close();
  });

  test("is refused without user_approved: true", async () => {
    for (const user_approved of [undefined, false]) {
      const result = await callSend(connected.client, { ...RAW_EMAIL, user_approved });
      expect(result.isError).toBe(true);
    }
    expect(prepareCalls).toHaveLength(0);
    expect(sends).toHaveLength(0);
  });

  test("needs exactly one of `to` and `mailing_list_id`", async () => {
    const both = await callSend(connected.client, {
      ...RAW_EMAIL,
      mailing_list_id: NEWSLETTER,
    });
    const { to: _to, ...neither } = RAW_EMAIL;
    const none = await callSend(connected.client, neither);
    for (const result of [both, none]) {
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("exactly one of `to`");
    }
    expect(sends).toHaveLength(0);
  });

  test("needs a template or both text and html", async () => {
    const { html: _html, ...textOnly } = RAW_EMAIL;
    const result = await callSend(connected.client, textOnly);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("both `text` and `html`");

    const mixed = await callSend(connected.client, {
      ...RAW_EMAIL,
      template_id: "password-reset",
    });
    expect(mixed.isError).toBe(true);
    expect(sends).toHaveLength(0);
  });

  test("is validated like a POST /api/send body, naming the field", async () => {
    const result = await callSend(connected.client, {
      ...RAW_EMAIL,
      reply_to: "not an address",
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("The email is invalid: reply_to");
    expect(prepareCalls).toHaveLength(0);
  });
});

describe("send_email failures", () => {
  test("a failing transport is a generic error that leaks nothing", async () => {
    sendError = new Error("SMTP 535 auth failed for user relay@internal");
    const { client } = await connect({ era: "2026-07-28", answer: accept });
    try {
      const result = await callSend(client, RAW_EMAIL);
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("failed to send the email");
      expect(textOf(result)).toContain("ask them again before retrying");
      expect(textOf(result)).not.toContain("535");
    } finally {
      await client.close();
    }
  });

  test("an internal error while checking the send leaks nothing either", async () => {
    prepareError = new OperationError(500, {
      error: "internal_server_error",
      message: "Failed to prepare email for sending! db.internal:5432",
    });
    const { client, asked } = await connect({ era: "2026-07-28", answer: accept });
    try {
      const result = await callSend(client, RAW_EMAIL);
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("Failed to check the email before sending it");
      expect(textOf(result)).not.toContain("db.internal");
      expect(asked).toHaveLength(0);
    } finally {
      await client.close();
    }
  });
});

describe("send_email's description", () => {
  test("tells agents to ask the user first, and is annotated as destructive", async () => {
    const { client } = await connect({ era: "2026-07-28" });
    try {
      const { tools } = await client.listTools();
      const tool = tools.find((candidate) => candidate.name === "send_email");
      expect(tool?.description).toContain("ALWAYS ASK THE USER FIRST");
      expect(tool?.description).toContain("explicit permission");
      expect(tool?.annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      });
      expect(tool?.inputSchema.required).toContain("user_approved");
    } finally {
      await client.close();
    }
  });
});
