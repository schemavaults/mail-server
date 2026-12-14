import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "@/lib/zod-openapi";
import type { TestEmailsRegistry } from "@/lib/mail-db";
import type { TestEmailAttachmentMetadata } from "@/lib/mail-db/test-email-attachments-table";
import type { TestEmailSummary } from "@/lib/mail-db/test-emails-table";
import {
  isoTimestamp,
  READ_ONLY,
  result,
  runOrFail,
  toIso,
  toolError,
  toolScope,
} from "./tool-helpers";

// Read-only MCP tools over the emails the fake-send test-database transport
// captured instead of delivering (TEST_EMAILS; the same data as
// GET /api/test-emails). Both require `mail:test-emails.read`
// (./tool-catalog.ts).

/** The registry reads the tools need (a fake in tests). */
export type McpTestEmailReader = Pick<TestEmailsRegistry, "listEmails" | "getEmail">;

/** Runs `read` with a reader over one database handle. */
export type WithTestEmailReader = <T>(
  read: (reader: McpTestEmailReader) => Promise<T>,
) => Promise<T>;

/** Default and largest page of list_test_emails. */
export const TEST_EMAILS_PAGE_SIZE = { default: 20, max: 100 } as const;

const attachmentMetadata = z.object({
  filename: z.string(),
  content_type: z
    .string()
    .nullable()
    .describe("The MIME type as the sender gave it; null when omitted."),
  content_id: z
    .string()
    .nullable()
    .describe(
      "Content-ID of an inline attachment (the HTML references it as `cid:<content_id>`); null for a regular attachment.",
    ),
  size_bytes: z.number().int(),
});

const testEmailHeaders = z.object({
  test_email_id: z.string().describe("Pass to read_test_email."),
  from: z.string(),
  to: z.array(z.string()).describe("After any mailing list expansion."),
  cc: z.array(z.string()),
  bcc: z.array(z.string()),
  reply_to: z.array(z.string()),
  subject: z.string(),
  captured_at: isoTimestamp.describe("When the send was captured."),
});

// ---- list_test_emails -------------------------------------------------------

const listTestEmailsInput = z.object({
  limit: z
    .number()
    .int()
    .min(1)
    .max(TEST_EMAILS_PAGE_SIZE.max)
    .default(TEST_EMAILS_PAGE_SIZE.default)
    .describe(
      `Page size (1–${TEST_EMAILS_PAGE_SIZE.max}, default ${TEST_EMAILS_PAGE_SIZE.default}).`,
    ),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe("How many emails to skip; pass the previous page's `next_offset`."),
});

const listTestEmailsOutput = z.object({
  offset: z.number().int(),
  next_offset: z
    .number()
    .int()
    .nullable()
    .describe("Offset of the next page; null on the last page."),
  emails: z
    .array(
      testEmailHeaders.extend({
        has_html: z.boolean(),
        has_text: z.boolean(),
        attachments: z.array(attachmentMetadata),
      }),
    )
    .describe("Newest first."),
});

// ---- read_test_email --------------------------------------------------------

const readTestEmailInput = z.object({
  test_email_id: z
    .string()
    .uuid()
    .describe("ID of the email, from list_test_emails."),
  include_attachment_content: z
    .boolean()
    .default(false)
    .describe(
      "Also return each attachment's bytes, base64-encoded (can be large). Default false: metadata only.",
    ),
});

const readTestEmailOutput = testEmailHeaders.extend({
  html: z.string().nullable().describe("The HTML body; null for a text-only send."),
  text: z.string().nullable().describe("The plain text body; null when none was sent."),
  attachments: z.array(
    attachmentMetadata.extend({
      content_base64: z
        .string()
        .optional()
        .describe("The bytes, base64-encoded; only with `include_attachment_content`."),
    }),
  ),
});

// ---- helpers ----------------------------------------------------------------

function headersOf(email: Omit<TestEmailSummary, "attachments">) {
  return {
    test_email_id: email.test_email_id,
    from: email.from_address,
    to: email.to_addresses,
    cc: email.cc_addresses,
    bcc: email.bcc_addresses,
    reply_to: email.reply_to_addresses,
    subject: email.subject,
    captured_at: toIso(email.created_at),
  };
}

function metadataOf(attachment: TestEmailAttachmentMetadata) {
  return {
    filename: attachment.filename,
    content_type: attachment.content_type,
    content_id: attachment.content_id,
    size_bytes: attachment.size_bytes,
  };
}

const READ_FAILED = toolError(
  "Failed to read the test emails from the database. Try again later.",
);

/** Registers the test email tools on `server`. */
export function registerTestEmailTools(
  server: McpServer,
  withReader: WithTestEmailReader,
): void {
  const listScope = toolScope("list_test_emails");
  server.registerTool(
    "list_test_emails",
    {
      title: "List captured test emails",
      description:
        "Lists the emails sent through the test-database transport, which stores each email instead of delivering it (for testing sends end to end), newest first: sender, recipients, subject and attachments. Real deliveries (other transports) are never stored. Read one in full with read_test_email. Paged: when `next_offset` is not null, call again with `offset` set to it. Results contain email addresses (personal data).",
      inputSchema: listTestEmailsInput,
      outputSchema: listTestEmailsOutput,
      annotations: READ_ONLY,
      scopeChallenge: listScope.scopeChallenge,
    },
    async ({ limit, offset }, ctx) => {
      const refused = listScope.scopeRefusal(ctx);
      if (refused) return refused;
      // One more than a page tells whether another page follows.
      const read = await runOrFail("list_test_emails", () =>
        withReader((reader) => reader.listEmails({ limit: limit + 1, offset })),
      );
      if (!read.ok) return READ_FAILED;

      const page = read.value.slice(0, limit);
      return result({
        offset,
        next_offset: read.value.length > limit ? offset + limit : null,
        emails: page.map((email) => ({
          ...headersOf(email),
          has_html: email.html !== null,
          has_text: email.text !== null,
          attachments: email.attachments.map(metadataOf),
        })),
      });
    },
  );

  const readScope = toolScope("read_test_email");
  server.registerTool(
    "read_test_email",
    {
      title: "Read a captured test email",
      description:
        "Reads one email captured by the test-database transport in full: sender, recipients, subject, its HTML and plain text bodies, and its attachments (their bytes only with `include_attachment_content`). The bodies may contain personal data and links meant for the recipient.",
      inputSchema: readTestEmailInput,
      outputSchema: readTestEmailOutput,
      annotations: READ_ONLY,
      scopeChallenge: readScope.scopeChallenge,
    },
    async ({ test_email_id, include_attachment_content }, ctx) => {
      const refused = readScope.scopeRefusal(ctx);
      if (refused) return refused;
      const read = await runOrFail("read_test_email", () =>
        withReader((reader) => reader.getEmail(test_email_id)),
      );
      if (!read.ok) return READ_FAILED;
      const email = read.value;
      if (email === null) {
        return toolError(
          `No test email has the ID '${test_email_id}'. Call list_test_emails for the IDs of captured emails.`,
        );
      }

      return result({
        ...headersOf(email),
        html: email.html,
        text: email.text,
        attachments: email.attachments.map((attachment) => ({
          ...metadataOf(attachment),
          ...(include_attachment_content
            ? { content_base64: attachment.content }
            : {}),
        })),
      });
    },
  );
}
