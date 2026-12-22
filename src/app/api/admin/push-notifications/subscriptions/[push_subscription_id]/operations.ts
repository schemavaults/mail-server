import "server-only";

import { isOperationError } from "@schemavaults/openapi-operations";
import { z } from "@/lib/zod-openapi";
import { defineOperation } from "@/lib/api/define-operation";
import { adminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { internalError, notFound } from "@/lib/api/errors";
import { uuidParam } from "@/lib/api/params";
import { errorResponses, messageResponse } from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import { PushSubscriptionsRegistry } from "@/lib/mail-db";

export const removePushSubscription = defineOperation({
  method: "delete",
  path: "/api/admin/push-notifications/subscriptions/{push_subscription_id}",
  operationId: "removePushSubscription",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "Turn push notifications off for one of your devices",
  description:
    "Forgets one of your devices: it gets no more notifications. Only your own devices can be removed.",
  auth: adminAuth(mailServerApiScopes.notificationsWrite),
  request: {
    params: z.object({
      push_subscription_id: uuidParam(
        "push_subscription_id",
        "ID of one of your devices.",
      ),
    }),
  },
  responses: {
    200: messageResponse("The device was removed."),
    ...errorResponses({
      404: "You have no device with that ID.",
      500: "Failed to remove the device.",
    }),
  },
  handler: async (ctx) => {
    const { push_subscription_id } = ctx.params;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const removed = await new PushSubscriptionsRegistry(dbh).removeForUser(
        ctx.auth.user.uid,
        push_subscription_id,
      );
      if (!removed) {
        throw notFound(
          "You have no push notification device with that ID.",
          "push_subscription_not_found",
        );
      }
    } catch (e: unknown) {
      if (isOperationError(e)) throw e;
      console.error("Failed to remove a push subscription: ", e);
      throw internalError("Failed to remove the push notification device!");
    }
    return ctx.json(200, {
      success: true,
      message: "Push notifications are off for that device.",
    });
  },
});
