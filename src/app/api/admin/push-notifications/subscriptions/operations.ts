import "server-only";

import { isOperationError } from "@schemavaults/openapi-operations";
import { defineOperation } from "@/lib/api/define-operation";
import { adminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { badRequest, conflict, internalError } from "@/lib/api/errors";
import {
  dataMessageResponse,
  dataResponse,
  errorResponses,
} from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import {
  PushSubscriptionsRegistry,
  WebPushSettingsRegistry,
  type PushSubscriptionSummary,
} from "@/lib/mail-db";
import { pushSubscriptionSummarySchema } from "@/lib/mail-db/push-subscriptions-table";
import {
  decodePushSubscriptionKeys,
  InvalidPushSubscriptionKeysError,
} from "@/lib/web-push/encryption";
import { encodeBase64Url } from "@/lib/web-push/base64url";
import {
  pushSubscriptionsListSchema,
  savePushSubscriptionBodySchema,
  type PushSubscriptionsList,
} from "./push-subscription-body-schema";

export const listPushSubscriptions = defineOperation({
  method: "get",
  path: "/api/admin/push-notifications/subscriptions",
  operationId: "listPushSubscriptions",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "List your push notification devices",
  description:
    "The devices (browsers or installed apps) you turned push notifications on in, newest first, and the VAPID public key a device subscribes with (null while push notifications are not configured).",
  auth: adminAuth(mailServerApiScopes.notificationsRead),
  responses: {
    200: dataResponse("Your devices.", pushSubscriptionsListSchema),
    ...errorResponses({ 500: "Failed to load your devices." }),
  },
  handler: async (ctx) => {
    let data: PushSubscriptionsList;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const [vapid_public_key, subscriptions] = await Promise.all([
        new WebPushSettingsRegistry(dbh).getPublicKey(),
        new PushSubscriptionsRegistry(dbh).listForUser(ctx.auth.user.uid),
      ]);
      data = { vapid_public_key, subscriptions: [...subscriptions] };
    } catch (e: unknown) {
      console.error("Failed to list push subscriptions: ", e);
      throw internalError("Failed to load your push notification devices!");
    }
    return ctx.json(200, { success: true, data });
  },
});

export const savePushSubscription = defineOperation({
  method: "post",
  path: "/api/admin/push-notifications/subscriptions",
  operationId: "savePushSubscription",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "Turn push notifications on for a device",
  description:
    "Saves a browser's push subscription (`PushSubscription.toJSON()`, made with the deployment's VAPID public key) as one of your devices. Saving the same endpoint again refreshes it. Which notifications you get is set by your preferences.",
  auth: adminAuth(mailServerApiScopes.notificationsWrite),
  request: {
    body: {
      contentType: "application/json",
      schema: savePushSubscriptionBodySchema,
      lenientContentType: true,
    },
  },
  responses: {
    200: dataMessageResponse("The saved device.", pushSubscriptionSummarySchema),
    ...errorResponses({
      400: "The subscription's keys are not a P-256 public key and a 16-byte secret.",
      409: "Push notifications are not configured for this deployment.",
      500: "Failed to save the device.",
    }),
  },
  handler: async (ctx) => {
    const { endpoint, keys, expirationTime, device_label } = ctx.body;
    let normalizedKeys: { p256dh: string; auth: string };
    try {
      const decoded = decodePushSubscriptionKeys(keys);
      normalizedKeys = {
        p256dh: encodeBase64Url(decoded.userAgentPublicKey),
        auth: encodeBase64Url(decoded.authSecret),
      };
    } catch (e: unknown) {
      if (e instanceof InvalidPushSubscriptionKeysError) {
        throw badRequest(e.message, "invalid_subscription_keys");
      }
      throw e;
    }

    let saved: PushSubscriptionSummary;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      if ((await new WebPushSettingsRegistry(dbh).getPublicKey()) === null) {
        throw conflict(
          "Push notifications are not set up for this deployment yet. An admin can set them up in Settings.",
          "push_not_configured",
        );
      }
      saved = await new PushSubscriptionsRegistry(dbh).save({
        user_id: ctx.auth.user.uid,
        endpoint,
        p256dh: normalizedKeys.p256dh,
        auth: normalizedKeys.auth,
        device_label:
          device_label === undefined || device_label === ""
            ? null
            : device_label,
        expiration_time: expirationTime ?? null,
      });
    } catch (e: unknown) {
      if (isOperationError(e)) throw e;
      console.error("Failed to save a push subscription: ", e);
      throw internalError("Failed to save the push notification device!");
    }
    return ctx.json(200, {
      success: true,
      data: saved,
      message: "Push notifications are on for this device.",
    });
  },
});
