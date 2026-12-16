import "server-only";

import { apiKeyIdOf, defineOperation } from "@/lib/api/define-operation";
import { apiKeyOrAdminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { errorResponses } from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { z } from "@/lib/zod-openapi";
import {
  dispatchPreparedSend,
  prepareSend,
  type MailingListSendResult,
} from "@/lib/send-request";
import {
  describeDeliverySummary,
  describeMissingSenderIdentification,
  SENDER_IDENTIFICATION_SETTING_NAMES,
} from "@/lib/mailing-list-compliance";
import { sendEmailRequestBodySchema } from "./send-email-request-body-schema";

/** What a send to a mailing list did (counts only, never addresses). */
const mailingListSendResultSchema = z
  .object({
    mailing_list_id: z.string().uuid(),
    mailing_list_name: z.string(),
    dry_run: z.boolean(),
    recipient_count: z.number().int().nonnegative().openapi({
      description: "Active members the send was for; each gets an email of their own.",
    }),
    delivered_count: z.number().int().nonnegative().openapi({
      description: "Emails the transport accepted (0 for a dry run).",
    }),
    failed_count: z.number().int().nonnegative().openapi({
      description:
        "Emails that could not be sent. The send carries on with the other members; failures are recorded in the email send log.",
    }),
    missing_sender_identification: z
      .array(z.enum(SENDER_IDENTIFICATION_SETTING_NAMES))
      .openapi({
        description:
          "Sender identification settings (at /admin/settings) that are not set. Real sends to a public list are refused while any is missing; private lists send without them.",
      }),
  })
  .openapi("MailingListSendResult");

const sendEmailSuccessSchema = z
  .object({
    success: z.literal(true),
    message: z.string(),
    mailing_list: mailingListSendResultSchema.optional().openapi({
      description: "Present when `to` named a mailing list.",
    }),
  })
  .openapi("SendEmailSuccessResponse");

function describeMailingListSend(result: MailingListSendResult): string {
  if (result.dry_run) {
    const base = `Validated a send to the mailing list '${result.mailing_list_name}': ${result.recipient_count} members would each get an email of their own.`;
    return result.missing_sender_identification.length > 0
      ? `${base} ${describeMissingSenderIdentification(result.missing_sender_identification)}`
      : base;
  }
  return describeDeliverySummary(result, result.mailing_list_name);
}

/**
 * Sends an email. Accepts either a mail-server API key or an admin access
 * token (scopes bypassed, keeping the in-app /admin/send-email page working);
 * the validation, template rendering, and dispatch behavior is identical
 * regardless of how the caller authenticated.
 *
 * API-key callers are held to the key's audience, sender and transport
 * scopes (`enforceApiKeyScopes()`). The checks and the dispatch live in
 * `@/lib/send-request`, shared with the MCP send_email tool.
 */
export const sendEmail = defineOperation({
  method: "post",
  path: "/api/send",
  operationId: "sendEmail",
  tags: [OPENAPI_TAGS.send],
  summary: "Send an email",
  description:
    "Sends a transactional email or a mailing-list send (when `to` is a mailing-list UUID). A mailing-list send goes out as one email per active member, addressed to that member only, with a footer (why they get it, the sender identification from /admin/settings and a personal unsubscribe link) and `List-Unsubscribe`/`List-Unsubscribe-Post` headers. If some members' emails fail the others are still sent: the response is 200 with `mailing_list.failed_count`; it fails (500) only when no member's email could be sent.",
  auth: apiKeyOrAdminAuth(
    mailServerApiScopes.send,
    "API-key callers are checked against the key's audience, sender, and transport scopes; admins bypass all scopes.",
  ),
  request: {
    body: {
      contentType: "application/json",
      schema: sendEmailRequestBodySchema,
      lenientContentType: true,
    },
  },
  responses: {
    200: {
      description:
        "The email was sent (or validated, for dry runs). For a mailing list, `mailing_list` says how many members it reached.",
      schema: sendEmailSuccessSchema,
    },
    ...errorResponses({
      400: "Invalid request body (including too many or too-large attachments), unknown/unconfigured/admin-disabled transport, invalid template, empty/oversized mailing list, cc/bcc on a mailing-list send (`cc_bcc_not_allowed_for_mailing_list`), or a real send to a public mailing list while the sender identification is incomplete (`sender_identification_missing`).",
      403: "The API key's audience, sender, or transport scope forbids this send (or the access token is not an admin's).",
      500: "Failed to prepare or dispatch the email.",
    }),
  },
  handler: async (ctx) => {
    const prepared = await prepareSend(ctx.body, {
      apiKeyId: apiKeyIdOf(ctx.auth),
    });
    const { mailingList } = await dispatchPreparedSend(prepared, {
      logSource: "/api/send",
    });

    if (mailingList !== null) {
      return ctx.json(200, {
        success: true,
        message: describeMailingListSend(mailingList),
        mailing_list: mailingList,
      });
    }
    return ctx.json(200, {
      success: true,
      message: "Successfully sent email!",
    });
  },
});
