import "server-only";

import {
  isOperationError,
  publicAccess,
} from "@schemavaults/openapi-operations";
import { z } from "@/lib/zod-openapi";
import { defineOperation } from "@/lib/api/define-operation";
import { badRequest, internalError } from "@/lib/api/errors";
import { errorResponses } from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import { UnsubscribeTokensRegistry } from "@/lib/mail-db";
import { hashApiKey } from "@/lib/api-keys/hashApiKey";
import { UNSUBSCRIBE_TOKEN_PATTERN } from "@/lib/mailing-list-compliance/unsubscribe-links";

/** 400 message for a token that matches no unsubscribe link. */
const INVALID_LINK_MESSAGE = "Unsubscribe link is invalid.";

const unsubscribeWithTokenSuccessSchema = z
  .object({
    success: z.literal(true),
    message: z.string(),
    mailing_list_name: z.string().openapi({
      description: "The list the address was unsubscribed from.",
    }),
    email: z.string().openapi({
      description: "The address the link was sent to, now unsubscribed.",
    }),
  })
  .openapi("UnsubscribeWithTokenSuccessResponse");

// The target of every mailing-list email's personal unsubscribe link:
// - mail clients POST here directly for the `List-Unsubscribe` header
//   (RFC 8058 one-click, body `List-Unsubscribe=One-Click`), and
// - the public page /mailing-lists/unsubscribe?token=… POSTs here when its
//   button is pressed (the page's GET changes nothing, so link scanners
//   never unsubscribe anyone).
// The body is never read: the token alone says which address leaves which
// list. Tokens never expire (CASL: links must work for 60+ days).
export const unsubscribeWithToken = defineOperation({
  method: "post",
  path: "/api/mailing-lists/unsubscribe/one-click",
  operationId: "unsubscribeWithToken",
  tags: [OPENAPI_TAGS.mailingLists],
  summary: "Unsubscribe with a personal unsubscribe link (one-click)",
  description:
    "Unsubscribes the one address the token was issued for from the one mailing list it was issued for, immediately (an UNSUBSCRIBE_RECORDS row, as POST /api/mailing-lists/unsubscribe adds). Every email sent to a mailing list carries a fresh token in its footer link (/mailing-lists/unsubscribe?token=…) and in its `List-Unsubscribe` header, which points here for RFC 8058 one-click unsubscribes. Only POST unsubscribes. Repeating it succeeds without adding another record. Tokens never expire.",
  auth: publicAccess(),
  request: {
    query: z.object({
      token: z
        .string()
        .regex(UNSUBSCRIBE_TOKEN_PATTERN, INVALID_LINK_MESSAGE)
        .openapi({
          description: "The personal unsubscribe token from the email.",
          example: "q3Jv0sJ0bQ4mWmVb0b7J8cJx0n2mR8t3cG9v1Yw2k5E",
        }),
    }),
    body: {
      contentType: "application/x-www-form-urlencoded",
      schema: z
        .object({
          "List-Unsubscribe": z.literal("One-Click").optional(),
        })
        .openapi("OneClickUnsubscribeRequestBody"),
      description:
        "`List-Unsubscribe=One-Click`, as mail clients send it (RFC 8058). Optional and ignored: the token alone decides.",
      required: false,
      documentOnly: true,
    },
  },
  responses: {
    200: {
      description: "The address is unsubscribed from the list.",
      schema: unsubscribeWithTokenSuccessSchema,
    },
    ...errorResponses({
      400: "The unsubscribe link is invalid.",
      500: "Failed to unsubscribe the address.",
    }),
  },
  handler: async (ctx) => {
    const { token } = ctx.query;

    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const registry = new UnsubscribeTokensRegistry(dbh);
      const unsubscribed = await registry.unsubscribeByTokenHash(
        await hashApiKey(token),
      );
      if (unsubscribed === null) {
        throw badRequest(INVALID_LINK_MESSAGE, "invalid_unsubscribe_link");
      }

      console.log(
        `[/api/mailing-lists/unsubscribe/one-click] ${unsubscribed.newly_unsubscribed ? "Unsubscribed" : "Already unsubscribed:"} an address from mailing list '${unsubscribed.mailing_list_id}'.`,
      );

      return ctx.json(200, {
        success: true,
        message: `You have been unsubscribed from ${unsubscribed.mailing_list_name}.`,
        mailing_list_name: unsubscribed.mailing_list_name,
        email: unsubscribed.email,
      });
    } catch (e: unknown) {
      if (isOperationError(e)) throw e;
      console.error("Failed to unsubscribe with an unsubscribe link: ", e);
      throw internalError(
        "Failed to unsubscribe your email address from the mailing list!",
      );
    }
  },
});
