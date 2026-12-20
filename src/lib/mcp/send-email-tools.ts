import "server-only";

import type { McpServer, ToolAnnotations } from "@modelcontextprotocol/server";
import { isOperationError } from "@schemavaults/openapi-operations";
import { z } from "@/lib/zod-openapi";
import { renderEmailTemplate } from "@/lib/EmailTemplatesCatalog";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import { MAIL_TRANSPORT_KINDS } from "@/lib/mail-transport";
import {
  MAX_RECIPIENTS_PER_SEND,
  type DispatchResult,
  type PreparedSend,
} from "@/lib/send-request";
import {
  sendEmailRequestBodySchema,
  type SendEmailRequestBody,
} from "@/app/api/send/send-email-request-body-schema";
import type { WithMailingListReader } from "./mailing-list-tools";
import {
  askUserToConfirm,
  clientCanConfirmWithUser,
  describeEmailForApproval,
  readUserConfirmation,
} from "./send-email-confirmation";
import { TEMPLATE_IDS } from "./template-tools";
import { result, runOrFail, toolError, toolScope } from "./tool-helpers";

// The one MCP tool that changes something: send_email sends an email, as an
// administrator's POST /api/send would (same checks and dispatch,
// `@/lib/send-request`). It requires `mail:send` (./tool-catalog.ts). Its
// description tells agents to show the user the email and ask for their
// permission before every send; clients that can, are also asked by the
// server to have the user confirm the email itself (./send-email-confirmation.ts).

/** How the tool sends (the database and real transports; fakes in tests). */
export interface McpEmailSender {
  /** Checks the send and resolves its transport and recipients (throws `/api/send`'s operation errors). */
  prepare: (body: SendEmailRequestBody) => Promise<PreparedSend>;
  /** Sends a prepared email, attributed in the logs to the calling admin and client. */
  send: (
    prepared: PreparedSend,
    caller: { uid: string | null; clientId: string },
  ) => Promise<DispatchResult | void>;
}

/** Sending is not read-only, cannot be undone and reaches outside this server. */
const SENDS_EMAIL: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
};

const addresses = z.array(z.string());

const sendEmailInput = z.object({
  user_approved: z
    .literal(true)
    .describe(
      "Records that you showed the user this exact email (sender, recipients, subject and content) and they explicitly told you to send it. Only ever true: if the user has not approved this email, do not call the tool, ask them.",
    ),
  to: addresses
    .min(1)
    .max(MAX_RECIPIENTS_PER_SEND)
    .optional()
    .describe(
      `Recipient email addresses (1–${MAX_RECIPIENTS_PER_SEND}). Give either \`to\` or \`mailing_list_id\`.`,
    ),
  mailing_list_id: z
    .string()
    .uuid()
    .optional()
    .describe(
      `Send to every active member of this mailing list (from list_mailing_lists) instead of \`to\`: one email per member, addressed to them only, with a footer (why they get it, the sender identification, a personal unsubscribe link). Refused when it has no members or more than ${MAX_RECIPIENTS_PER_SEND}, with \`cc\`/\`bcc\`, and, for a public list, while the sender identification at /admin/settings is incomplete.`,
    ),
  cc: addresses.optional().describe("Cc recipient email addresses."),
  bcc: addresses.optional().describe("Bcc recipient email addresses."),
  from: z
    .string()
    .optional()
    .describe(
      "Sender: a bare address, or `Display Name <address>`. Defaults to this server's default sender.",
    ),
  reply_to: z
    .string()
    .optional()
    .describe("Reply-to address: a bare address, or `Display Name <address>`."),
  subject: z.string().describe("The subject line."),
  template_id: z
    .enum(TEMPLATE_IDS)
    .optional()
    .describe(
      "Send this template (list_email_templates), rendered with `template_props`. Give either a template or both `text` and `html`.",
    ),
  template_props: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      "The template's props (list_email_templates describes them; render_email_template previews the result).",
    ),
  text: z.string().optional().describe("Plain text body (with `html`)."),
  html: z.string().optional().describe("HTML body (with `text`)."),
  transport: z
    .enum(MAIL_TRANSPORT_KINDS)
    .optional()
    .describe(
      "Which configured transport delivers the email (list_mail_transports). Defaults to the server's default transport.",
    ),
});

type SendEmailInput = z.output<typeof sendEmailInput>;

const sendEmailOutput = z.object({
  sent: z.literal(true),
  recipient_count: z
    .number()
    .int()
    .describe(
      "How many addresses the email was sent to in To (a mailing list's active members); cc and bcc not counted.",
    ),
  mailing_list_id: z
    .string()
    .nullable()
    .describe("The mailing list the email went to, or null."),
  transport: z.string().describe("The transport that accepted the email."),
  failed_count: z
    .number()
    .int()
    .optional()
    .describe(
      "For a mailing list: members whose email could not be sent (the others were sent). Present only when some failed.",
    ),
  confirmed_by: z
    .enum(["user", "agent"])
    .describe(
      "Who confirmed the send to the server: `user` when the user accepted the confirmation the server asked the client to show, `agent` when the client cannot show one and the send relied on `user_approved`.",
    ),
});

const DESCRIPTION =
  "Sends an email from this mail server to real recipients; a sent email cannot be recalled. " +
  "ALWAYS ASK THE USER FIRST. Before every call, show the user the complete email (sender, every recipient, for a mailing list its name and member count, the subject, and the content, rendering a template with render_email_template to show it) and ask for their explicit permission to send it. " +
  "Call this tool only after the user approved that exact email, and set `user_approved` to true to record it. Ask again for every further email and after any change; never send on your own initiative, to recipients the user did not approve, or to retry a failed send without asking. " +
  "When your MCP client supports elicitation, the server also asks the user to confirm the email in the client before sending, and sends nothing unless they accept. " +
  `Give \`to\` (1–${MAX_RECIPIENTS_PER_SEND} addresses) or \`mailing_list_id\`, and either \`template_id\` with \`template_props\` (list_email_templates) or both \`text\` and \`html\`. Attachments are not supported by this tool.`;

/** Request body field → the tool's input name, for validation messages. */
const INPUT_NAMES: Record<string, string> = {
  replyTo: "reply_to",
  message: "template_id/template_props/text/html",
};

/** The tool's input as a POST /api/send body, or what is wrong with it. */
function toSendRequestBody(
  input: SendEmailInput,
): { ok: true; body: SendEmailRequestBody } | { ok: false; message: string } {
  const hasList = input.mailing_list_id !== undefined;
  if ((input.to !== undefined) === hasList) {
    return {
      ok: false,
      message: "Give exactly one of `to` (addresses) and `mailing_list_id`.",
    };
  }
  const hasTemplate = input.template_id !== undefined;
  const hasText = input.text !== undefined || input.html !== undefined;
  if (hasTemplate === hasText) {
    return {
      ok: false,
      message:
        "Give either `template_id` (with `template_props`) or both `text` and `html`.",
    };
  }
  if (!hasTemplate && (input.text === undefined || input.html === undefined)) {
    return {
      ok: false,
      message: "An email without a template needs both `text` and `html`.",
    };
  }
  if (!hasTemplate && input.template_props !== undefined) {
    return { ok: false, message: "`template_props` goes with `template_id`." };
  }

  const parsed = sendEmailRequestBodySchema.safeParse({
    to: hasList ? input.mailing_list_id : input.to,
    subject: input.subject,
    message: hasTemplate
      ? { template_id: input.template_id, template_props: input.template_props ?? {} }
      : { text: input.text, html: input.html },
    ...(input.from === undefined ? {} : { from: input.from }),
    ...(input.reply_to === undefined ? {} : { replyTo: input.reply_to }),
    ...(input.cc === undefined ? {} : { cc: input.cc }),
    ...(input.bcc === undefined ? {} : { bcc: input.bcc }),
    ...(input.transport === undefined ? {} : { transport: input.transport }),
  });
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => {
      const [field, ...rest] = issue.path.map(String);
      const name = [INPUT_NAMES[field ?? ""] ?? field, ...rest].join(".");
      return name === "" ? issue.message : `${name}: ${issue.message}`;
    });
    return { ok: false, message: `The email is invalid: ${problems.join("; ")}` };
  }
  return { ok: true, body: parsed.data };
}

/** A refused or failed send as a tool error (never a raw exception message). */
function sendFailure(stage: "check" | "send", e: unknown) {
  if (isOperationError(e) && e.status < 500) {
    return toolError(`${e.body.message} Nothing was sent.`);
  }
  console.error(`[mcp] send_email ${stage} failed: `, e);
  return stage === "check"
    ? toolError(
        "Failed to check the email before sending it. Nothing was sent; try again later.",
      )
    : toolError(
        "The mail server failed to send the email. Tell the user, and ask them again before retrying.",
      );
}

/** Registers the send_email tool on `server`. */
export function registerSendEmailTools(
  server: McpServer,
  sender: McpEmailSender,
  withMailingListReader: WithMailingListReader,
): void {
  const sendScope = toolScope("send_email");
  server.registerTool(
    "send_email",
    {
      title: "Send an email (ask the user first)",
      description: DESCRIPTION,
      inputSchema: sendEmailInput,
      outputSchema: sendEmailOutput,
      annotations: SENDS_EMAIL,
      scopeChallenge: sendScope.scopeChallenge,
    },
    async (input, ctx) => {
      const refused = sendScope.scopeRefusal(ctx);
      if (refused) return refused;

      const built = toSendRequestBody(input);
      if (!built.ok) return toolError(`${built.message} Nothing was sent.`);
      const { body } = built;

      // What the recipients will read, for the user to approve; rendering
      // also checks a template's props before anything else is done.
      let previewText: string;
      let contentSource: string;
      if ("template_id" in body.message) {
        const templateId = input.template_id!;
        try {
          previewText = (
            await renderEmailTemplate(templateId, body.message.template_props)
          ).text;
        } catch (e: unknown) {
          if (e instanceof BadEmailTemplatePropsError) {
            return toolError(
              `${e.message} Call list_email_templates for the props '${templateId}' takes. Nothing was sent.`,
            );
          }
          console.error(`[mcp] send_email: rendering '${templateId}' failed: `, e);
          return toolError(
            `Failed to render the template '${templateId}'. Nothing was sent.`,
          );
        }
        contentSource = `the template '${templateId}' (its plain text version below)`;
      } else {
        previewText = body.message.text;
        contentSource = "the text and HTML given (the plain text below)";
      }

      let prepared: PreparedSend;
      try {
        prepared = await sender.prepare(body);
      } catch (e: unknown) {
        return sendFailure("check", e);
      }

      let mailingListName: string | null = null;
      if (prepared.mailingListId !== null) {
        const listId = prepared.mailingListId;
        const lists = await runOrFail("send_email", () =>
          withMailingListReader((reader) => reader.listMailingLists("all")),
        );
        if (lists.ok) {
          mailingListName =
            lists.value.find((list) => list.mailing_list_id === listId)?.name ??
            null;
        }
      }

      const summary = describeEmailForApproval(prepared, {
        mailingListName,
        previewText,
        contentSource,
      });

      // The user confirms through the client when it can ask them.
      let confirmedBy: "user" | "agent" = "agent";
      if (clientCanConfirmWithUser(ctx)) {
        const answer = readUserConfirmation(ctx, summary);
        if (answer === "unanswered") return askUserToConfirm(summary);
        if (answer === "declined") {
          return toolError(
            "The user did not confirm sending this email, so nothing was sent. Do not send it unless the user asks again.",
          );
        }
        confirmedBy = "user";
      }

      const authInfo = ctx.http?.authInfo;
      let dispatched: DispatchResult | void;
      try {
        dispatched = await sender.send(prepared, {
          uid: (authInfo?.extra?.uid as string | null | undefined) ?? null,
          clientId: authInfo?.clientId ?? "unknown",
        });
      } catch (e: unknown) {
        return sendFailure("send", e);
      }

      const recipients = Array.isArray(prepared.to) ? prepared.to : [prepared.to];
      const failedCount = dispatched?.mailingList?.failed_count ?? 0;
      return result({
        sent: true as const,
        recipient_count: recipients.length,
        mailing_list_id: prepared.mailingListId,
        transport: prepared.transportId,
        ...(failedCount > 0 ? { failed_count: failedCount } : {}),
        confirmed_by: confirmedBy,
      });
    },
  );
}
