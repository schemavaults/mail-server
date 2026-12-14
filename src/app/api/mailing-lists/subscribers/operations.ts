import "server-only";

import { z } from "@/lib/zod-openapi";
import { defineOperation } from "@/lib/api/define-operation";
import { adminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { internalError } from "@/lib/api/errors";
import { uuidParam } from "@/lib/api/params";
import { dataResponse, errorResponses } from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { MailingListRegistry } from "@/lib/mail-db";
import type { MailingListMembership } from "@/lib/mail-db";
import { listSubscriberStatuses } from "@/lib/mail-db/mailing-list-membership";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";

/** One subscriber of the list, and whether it is still in it. */
const mailingListSubscriberWithStatusSchema = z
  .object({
    mailing_list_id: z.string().uuid(),
    email: z.string(),
    status: z.enum(["active", "unsubscribed"]).openapi({
      description:
        "`active`: a send to the list reaches the address. `unsubscribed`: the address unsubscribed from the list, and sends to it skip the address.",
    }),
    subscribe_time: z.number().nonnegative().openapi({
      description: "Subscription time as a Unix timestamp in milliseconds.",
    }),
    unsubscribe_time: z.number().nonnegative().nullable().openapi({
      description:
        "The address's latest unsubscribe from the list as a Unix timestamp in milliseconds; null while active.",
    }),
  })
  .openapi("MailingListSubscriberWithStatus");

export const listSubscribers = defineOperation({
  method: "get",
  path: "/api/mailing-lists/subscribers",
  operationId: "listSubscribers",
  tags: [OPENAPI_TAGS.mailingLists],
  summary: "List a mailing list's subscribers",
  description:
    "Every address that subscribed to the list, most recently subscribed first, each marked `active` (a send to the list reaches it) or `unsubscribed` (it unsubscribed, so sends skip it). Each address appears once, compared case-insensitively. Filter with `status`.",
  auth: adminAuth(mailServerApiScopes.subscribersRead),
  request: {
    query: z.object({
      mailing_list_id: uuidParam(
        "mailing_list_id",
        "ID of the mailing list whose subscribers to list.",
      ),
      status: z
        .enum(["active", "unsubscribed", "all"])
        .default("all")
        .openapi({
          description:
            "Only active members, only unsubscribed subscribers, or `all` (default).",
        }),
    }),
  },
  responses: {
    200: dataResponse(
      "The mailing list's subscribers.",
      z.array(mailingListSubscriberWithStatusSchema),
    ),
    ...errorResponses({ 500: "Failed to list subscribers." }),
  },
  handler: async (ctx) => {
    const { mailing_list_id, status } = ctx.query;

    let membership: MailingListMembership;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const mailRegistry = new MailingListRegistry(dbh);
      membership = await mailRegistry.getMailingListMembership(mailing_list_id);
    } catch (e: unknown) {
      console.error("Failed to list subscribers: ", e);
      throw internalError("Failed to list subscribers!");
    }

    const subscribers = listSubscriberStatuses(membership)
      .filter((subscriber) => status === "all" || subscriber.status === status)
      .map((subscriber) => ({ mailing_list_id, ...subscriber }));

    return ctx.json(200, { success: true, data: subscribers });
  },
});
