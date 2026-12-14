import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpApp } from "../server";
import { TEST_EMAILS_PAGE_SIZE, type McpTestEmailReader } from "../test-email-tools";
import { EmailTemplatesCatalog } from "@/lib/EmailTemplatesCatalog";
import sampleEmailTemplateProps from "@/lib/EmailTemplatesCatalog/sampleProps";
import type { TestEmail } from "@/lib/mail-db";
import type { TransportStatus } from "@/app/api/admin/transports/transport-status-schema";

// The template, test email and transport tools of /mcp, called by a
// 2026-07-28 client holding every tool's scope (authentication and scopes:
// ./mcp-server.test.ts). Templates render for real; the database is faked.

const MCP_URL = "https://mail.acme.test/mcp";
const ADMIN_TOKEN = "admin-access-token";
const MCP_SCOPES =
  "mail:mailing-lists.read mail:subscribers.read mail:templates.read mail:test-emails.read mail:transports.read";

function testEmail(n: number, overrides: Partial<TestEmail> = {}): TestEmail {
  return {
    test_email_id: `00000000-0000-4000-8000-00000000000${n}`,
    from_address: "Acme <noreply@acme.test>",
    to_addresses: [`user${n}@example.com`],
    cc_addresses: [],
    bcc_addresses: [],
    reply_to_addresses: [],
    subject: `Email ${n}`,
    html: `<p>Hello ${n}</p>`,
    text: `Hello ${n}`,
    created_at: Date.UTC(2026, 11, n),
    attachments: [],
    ...overrides,
  };
}

/** Newest first, as the registry lists them. */
const EMAILS: TestEmail[] = [
  testEmail(3, {
    cc_addresses: ["cc@example.com"],
    html: null,
    attachments: [
      {
        filename: "invoice.pdf",
        content_type: "application/pdf",
        content_id: null,
        size_bytes: 3,
        content: "YWJj",
      },
    ],
  }),
  testEmail(2),
  testEmail(1),
];

const fakeTestEmails: McpTestEmailReader = {
  listEmails: async ({ limit, offset }) =>
    EMAILS.slice(offset, offset + limit).map((email) => ({
      ...email,
      attachments: email.attachments.map(({ content: _content, ...metadata }) => metadata),
    })),
  getEmail: async (id) => EMAILS.find((email) => email.test_email_id === id) ?? null,
};

const TRANSPORTS: TransportStatus[] = [
  { id: "resend", configured: true, is_default: true, enabled: true },
  { id: "smtp", configured: false, is_default: false, enabled: true },
  { id: "test-database-transport", configured: true, is_default: false, enabled: false },
];

let databaseFails = false;
function failIfAsked(): void {
  if (databaseFails) throw new Error("connect ECONNREFUSED db.internal.example:5432");
}

const app = createMcpApp({
  withMailingListReader: async () => {
    throw new Error("not used here");
  },
  withTestEmailReader: async (read) => {
    failIfAsked();
    return await read(fakeTestEmails);
  },
  loadTransportStatuses: async () => {
    failIfAsked();
    return TRANSPORTS;
  },
  authResolvers: {
    "schemavaults-access-token": async (c, scheme) =>
      c.req.header("authorization") === `Bearer ${ADMIN_TOKEN}`
        ? {
            scheme: scheme.name,
            user: { uid: "8d7f6e5c-4b3a-4291-8f7e-6d5c4b3a2910", admin: true } as never,
            isAdmin: true,
            scope: MCP_SCOPES,
            clientId: "dynamic-client-123",
          }
        : null,
  },
});

let client: Client;
let originalConsoleError: typeof console.error;

beforeEach(async () => {
  databaseFails = false;
  originalConsoleError = console.error;
  client = new Client(
    { name: "mcp-read-tools-test", version: "1.0.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } } as ConstructorParameters<typeof Client>[1],
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      fetch: async (input, init) => await app.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } },
    }),
  );
});

afterEach(async () => {
  console.error = originalConsoleError;
  await client.close();
});

async function call(name: string, args: Record<string, unknown> = {}) {
  return await client.callTool({ name, arguments: args });
}

/** Runs `run` with console.error silenced (expected failure logs). */
async function quietly<T>(run: () => Promise<T>): Promise<T> {
  console.error = () => {};
  return await run();
}

describe("list_email_templates", () => {
  test("lists every template with its description and sample props", async () => {
    const result = await call("list_email_templates");
    expect(result.isError).toBeFalsy();
    const { templates } = result.structuredContent as {
      templates: { template_id: string; description: string; sample_props: unknown }[];
    };
    expect(templates.map((t) => t.template_id).sort()).toEqual(
      Object.keys(EmailTemplatesCatalog).sort(),
    );
    const reset = templates.find((t) => t.template_id === "password-reset");
    expect(reset?.description).toContain("resetLink");
    expect(reset?.sample_props).toEqual(sampleEmailTemplateProps["password-reset"]);
  });
});

describe("render_email_template", () => {
  test("renders with the props given, to HTML and plain text", async () => {
    const resetLink = "https://acme.test/reset/token-from-the-agent";
    const result = await call("render_email_template", {
      template_id: "password-reset",
      props: { resetLink, expiresInMinutes: 42 },
    });
    expect(result.isError).toBeFalsy();
    const output = result.structuredContent as {
      used_sample_props: boolean;
      html: string;
      text: string;
    };
    expect(output.used_sample_props).toBe(false);
    expect(output.html).toContain("<html");
    expect(output.html).toContain(resetLink);
    expect(output.text).toContain(resetLink);
    expect(output.text).toContain("42 minutes");
  });

  test("uses the template's sample props when none are given", async () => {
    const result = await call("render_email_template", { template_id: "welcome" });
    expect(result.isError).toBeFalsy();
    const output = result.structuredContent as { used_sample_props: boolean; html: string };
    expect(output.used_sample_props).toBe(true);
    expect(output.html).toContain("<html");
  });

  test("returns only the body `format` asks for", async () => {
    const text = await call("render_email_template", {
      template_id: "password-reset",
      format: "text",
    });
    expect(text.structuredContent).toMatchObject({ html: null });
    expect((text.structuredContent as { text: string }).text.length).toBeGreaterThan(0);

    const html = await call("render_email_template", {
      template_id: "password-reset",
      format: "html",
    });
    expect(html.structuredContent).toMatchObject({ text: null });
  });

  test("reports props that do not fit as a tool error naming the prop", async () => {
    const result = await call("render_email_template", {
      template_id: "password-reset",
      props: { resetLink: "https://acme.test/reset" },
    });
    expect(result.isError).toBe(true);
    const text = JSON.stringify(result.content);
    expect(text).toContain("expiresInMinutes");
    expect(text).toContain("list_email_templates");
  });

  test("refuses a template that does not exist", async () => {
    const outcome = await call("render_email_template", { template_id: "no-such-template" }).then(
      (result) => ({ isError: result.isError === true, text: JSON.stringify(result.content) }),
      (error: unknown) => ({ isError: true, text: String(error) }),
    );
    expect(outcome.isError).toBe(true);
    expect(outcome.text).toContain("template_id");
  });
});

describe("list_test_emails", () => {
  test("lists captured emails newest first, without their bodies", async () => {
    const result = await call("list_test_emails");
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      offset: 0,
      next_offset: null,
      emails: [
        {
          test_email_id: EMAILS[0]!.test_email_id,
          from: "Acme <noreply@acme.test>",
          to: ["user3@example.com"],
          cc: ["cc@example.com"],
          bcc: [],
          reply_to: [],
          subject: "Email 3",
          captured_at: "2026-12-03T00:00:00.000Z",
          has_html: false,
          has_text: true,
          attachments: [
            {
              filename: "invoice.pdf",
              content_type: "application/pdf",
              content_id: null,
              size_bytes: 3,
            },
          ],
        },
        expect.objectContaining({ subject: "Email 2", has_html: true }),
        expect.objectContaining({ subject: "Email 1" }),
      ],
    });
  });

  test("pages with `limit` and `next_offset`", async () => {
    const first = await call("list_test_emails", { limit: 2 });
    expect(first.structuredContent).toMatchObject({ offset: 0, next_offset: 2 });
    expect((first.structuredContent as { emails: unknown[] }).emails).toHaveLength(2);

    const last = await call("list_test_emails", { limit: 2, offset: 2 });
    expect(last.structuredContent).toMatchObject({
      offset: 2,
      next_offset: null,
      emails: [expect.objectContaining({ subject: "Email 1" })],
    });
  });

  test("refuses a page size over the maximum", async () => {
    const outcome = await call("list_test_emails", {
      limit: TEST_EMAILS_PAGE_SIZE.max + 1,
    }).then(
      (result) => result.isError === true,
      () => true,
    );
    expect(outcome).toBe(true);
  });
});

describe("read_test_email", () => {
  test("reads one email in full, attachments as metadata by default", async () => {
    const result = await call("read_test_email", { test_email_id: EMAILS[1]!.test_email_id });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      subject: "Email 2",
      to: ["user2@example.com"],
      html: "<p>Hello 2</p>",
      text: "Hello 2",
      attachments: [],
    });

    const withAttachment = await call("read_test_email", {
      test_email_id: EMAILS[0]!.test_email_id,
    });
    expect(withAttachment.structuredContent).toMatchObject({
      html: null,
      attachments: [
        { filename: "invoice.pdf", content_type: "application/pdf", size_bytes: 3 },
      ],
    });
    expect(JSON.stringify(withAttachment.structuredContent)).not.toContain("YWJj");
  });

  test("returns attachment bytes when asked", async () => {
    const result = await call("read_test_email", {
      test_email_id: EMAILS[0]!.test_email_id,
      include_attachment_content: true,
    });
    expect(result.structuredContent).toMatchObject({
      attachments: [{ filename: "invoice.pdf", content_base64: "YWJj" }],
    });
  });

  test("reports an unknown ID as a tool error", async () => {
    const result = await call("read_test_email", {
      test_email_id: "99999999-9999-4999-8999-999999999999",
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("list_test_emails");
  });
});

describe("list_mail_transports", () => {
  test("lists each transport's status and the default, never credentials", async () => {
    const result = await call("list_mail_transports");
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      default_transport: "resend",
      transports: [
        { transport_id: "resend", configured: true, is_default: true, enabled: true },
        { transport_id: "smtp", configured: false, is_default: false, enabled: true },
        {
          transport_id: "test-database-transport",
          configured: true,
          is_default: false,
          enabled: false,
        },
      ],
    });
  });

  test("no tool changes a transport", async () => {
    const { tools } = await client.listTools();
    const transportTools = tools.filter((tool) => tool.name.includes("transport"));
    expect(transportTools.map((tool) => tool.name)).toEqual(["list_mail_transports"]);
    expect(transportTools[0]?.annotations?.readOnlyHint).toBe(true);
  });
});

describe("a database failure", () => {
  test("is a generic tool error that leaks no details", async () => {
    databaseFails = true;
    for (const [name, args] of [
      ["list_test_emails", {}],
      ["read_test_email", { test_email_id: EMAILS[0]!.test_email_id }],
      ["list_mail_transports", {}],
    ] as const) {
      const result = await quietly(() => call(name, args));
      expect(result.isError, name).toBe(true);
      const text = JSON.stringify(result.content);
      expect(text, name).toContain("Try again later");
      expect(text, name).not.toContain("ECONNREFUSED");
    }
  });
});
