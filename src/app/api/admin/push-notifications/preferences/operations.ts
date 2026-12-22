import "server-only";

import { isOperationError } from "@schemavaults/openapi-operations";
import { defineOperation } from "@/lib/api/define-operation";
import { adminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { badRequest, internalError } from "@/lib/api/errors";
import {
  dataMessageResponse,
  dataResponse,
  errorResponses,
} from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import {
  MailingListRegistry,
  PushNotificationPreferencesRegistry,
} from "@/lib/mail-db";
import {
  PUSH_NOTIFICATION_FREQUENCY_LABELS,
  pushNotificationPreferencesSchema,
  updatePushNotificationPreferencesBodySchema,
  type PushNotificationPreferences,
} from "@/lib/push-notifications/preferences";

export const getPushNotificationPreferences = defineOperation({
  method: "get",
  path: "/api/admin/push-notifications/preferences",
  operationId: "getPushNotificationPreferences",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "Read your notification preferences",
  description:
    "Which push notifications you get, per topic. `mailing_list_joins`: summaries of how many people joined mailing lists, at most once per `frequency` and only when someone joined.",
  auth: adminAuth(mailServerApiScopes.notificationsRead),
  responses: {
    200: dataResponse(
      "Your notification preferences.",
      pushNotificationPreferencesSchema,
    ),
    ...errorResponses({ 500: "Failed to load your preferences." }),
  },
  handler: async (ctx) => {
    let preferences: PushNotificationPreferences;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      preferences = {
        mailing_list_joins: await new PushNotificationPreferencesRegistry(
          dbh,
        ).getMailingListJoins(ctx.auth.user.uid),
      };
    } catch (e: unknown) {
      console.error("Failed to load push notification preferences: ", e);
      throw internalError("Failed to load your notification preferences!");
    }
    return ctx.json(200, { success: true, data: preferences });
  },
});

export const updatePushNotificationPreferences = defineOperation({
  method: "patch",
  path: "/api/admin/push-notifications/preferences",
  operationId: "updatePushNotificationPreferences",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "Change your notification preferences",
  description:
    "Changes the given preferences; omitted ones keep their values. Turning `mailing_list_joins` on starts counting sign-ups from now (earlier ones are never reported). `mailing_list_ids` must name existing lists (null = every list, including lists created later).",
  auth: adminAuth(mailServerApiScopes.notificationsWrite),
  request: {
    body: {
      contentType: "application/json",
      schema: updatePushNotificationPreferencesBodySchema,
      lenientContentType: true,
    },
  },
  responses: {
    200: dataMessageResponse(
      "Your updated notification preferences.",
      pushNotificationPreferencesSchema,
    ),
    ...errorResponses({
      400: "Nothing to change, or an unknown mailing list.",
      500: "Failed to save your preferences.",
    }),
  },
  handler: async (ctx) => {
    const update = ctx.body.mailing_list_joins;
    if (update === undefined || Object.keys(update).length === 0) {
      throw badRequest("No preferences to update.", "nothing_to_update");
    }

    let preferences: PushNotificationPreferences;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      if (update.mailing_list_ids) {
        const known = new Set(
          (await new MailingListRegistry(dbh).listMailingLists("all")).map(
            (list) => list.mailing_list_id,
          ),
        );
        const unknown = update.mailing_list_ids.filter((id) => !known.has(id));
        if (unknown.length > 0) {
          throw badRequest(
            `No mailing list with the ID '${unknown[0]}'.`,
            "unknown_mailing_list",
          );
        }
      }
      preferences = {
        mailing_list_joins: await new PushNotificationPreferencesRegistry(
          dbh,
        ).updateMailingListJoins(ctx.auth.user.uid, update),
      };
    } catch (e: unknown) {
      if (isOperationError(e)) throw e;
      console.error("Failed to save push notification preferences: ", e);
      throw internalError("Failed to save your notification preferences!");
    }

    const joins = preferences.mailing_list_joins;
    return ctx.json(200, {
      success: true,
      data: preferences,
      message: joins.enabled
        ? `Mailing list sign-up summaries are on: ${PUSH_NOTIFICATION_FREQUENCY_LABELS[joins.frequency].toLowerCase()}, when someone joins ${joins.mailing_list_ids === null ? "any list" : joins.mailing_list_ids.length === 1 ? "the chosen list" : "one of the chosen lists"}.`
        : "Mailing list sign-up summaries are off.",
    });
  },
});
