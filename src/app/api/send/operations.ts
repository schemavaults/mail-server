import "server-only";

import { apiKeyIdOf, defineOperation } from "@/lib/api/define-operation";
import { apiKeyOrAdminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { errorResponses, messageResponse } from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { dispatchPreparedSend, prepareSend } from "@/lib/send-request";
import { sendEmailRequestBodySchema } from "./send-email-request-body-schema";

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
    "Sends a transactional email or a mailing-list send (when `to` is a mailing-list UUID).",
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
    200: messageResponse("The email was sent (or validated, for dry runs)."),
    ...errorResponses({
      400: "Invalid request body (including too many or too-large attachments), unknown/unconfigured/admin-disabled transport, invalid template, or empty/oversized mailing list.",
      403: "The API key's audience, sender, or transport scope forbids this send (or the access token is not an admin's).",
      500: "Failed to prepare or dispatch the email.",
    }),
  },
  handler: async (ctx) => {
    const prepared = await prepareSend(ctx.body, {
      apiKeyId: apiKeyIdOf(ctx.auth),
    });
    await dispatchPreparedSend(prepared, { logSource: "/api/send" });

    return ctx.json(200, {
      success: true,
      message: "Successfully sent email!",
    });
  },
});
