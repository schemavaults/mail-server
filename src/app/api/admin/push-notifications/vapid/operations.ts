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
  messageResponse,
} from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import { WebPushSettingsRegistry } from "@/lib/mail-db";
import {
  webPushConfigurationSchema,
  type WebPushConfiguration,
} from "@/lib/mail-db/web-push-settings-table";
import {
  generateVapidKeyPair,
  InvalidVapidKeyError,
  validateVapidKeyPair,
  type VapidKeyPair,
} from "@/lib/web-push/vapid";
import { updateWebPushConfigurationBodySchema } from "./update-vapid-body-schema";

function devices(count: number): string {
  return count === 1 ? "1 device" : `${count} devices`;
}

export const getWebPushConfiguration = defineOperation({
  method: "get",
  path: "/api/admin/push-notifications/vapid",
  operationId: "getWebPushConfiguration",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "Read the push notification (VAPID) configuration",
  description:
    "The deployment's VAPID public key and subject, whether push notifications are configured, and how many devices receive them. The private key is never returned.",
  auth: adminAuth(mailServerApiScopes.settingsRead),
  responses: {
    200: dataResponse(
      "The push notification configuration.",
      webPushConfigurationSchema,
    ),
    ...errorResponses({ 500: "Failed to load the configuration." }),
  },
  handler: async (ctx) => {
    let configuration: WebPushConfiguration;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      configuration = await new WebPushSettingsRegistry(dbh).getConfiguration();
    } catch (e: unknown) {
      console.error("Failed to load the push notification configuration: ", e);
      throw internalError("Failed to load the push notification configuration!");
    }
    return ctx.json(200, { success: true, data: configuration });
  },
});

export const updateWebPushConfiguration = defineOperation({
  method: "put",
  path: "/api/admin/push-notifications/vapid",
  operationId: "updateWebPushConfiguration",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "Set the VAPID subject and/or key pair",
  description:
    "Sets the VAPID subject (a `mailto:` address or `https:` URL push services can contact the operator at) and/or replaces the key pair, generating one (`keys.action: \"generate\"`) or importing one (`\"import\"`, checked to be a matching P-256 pair). Push notifications work once both are set. Replacing the key pair removes every device's subscription (they were made with the old public key), so every admin turns notifications on again.",
  auth: adminAuth(mailServerApiScopes.settingsWrite),
  request: {
    body: {
      contentType: "application/json",
      schema: updateWebPushConfigurationBodySchema,
      lenientContentType: true,
    },
  },
  responses: {
    200: dataMessageResponse(
      "The updated configuration.",
      webPushConfigurationSchema,
    ),
    ...errorResponses({
      400: "Nothing to change, or an imported key pair that is malformed or does not match.",
      500: "Failed to save the configuration.",
    }),
  },
  handler: async (ctx) => {
    const { subject, keys: keysRequest } = ctx.body;
    if (subject === undefined && keysRequest === undefined) {
      throw badRequest("Nothing to update.", "nothing_to_update");
    }

    let keys: VapidKeyPair | undefined;
    if (keysRequest?.action === "generate") {
      keys = await generateVapidKeyPair();
    } else if (keysRequest?.action === "import") {
      try {
        keys = await validateVapidKeyPair({
          publicKey: keysRequest.public_key,
          privateKey: keysRequest.private_key,
        });
      } catch (e: unknown) {
        if (e instanceof InvalidVapidKeyError) {
          throw badRequest(e.message, "invalid_vapid_keys");
        }
        throw e;
      }
    }

    let configuration: WebPushConfiguration;
    let removed: number;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const registry = new WebPushSettingsRegistry(dbh);
      removed = (
        await registry.update(
          {
            ...(subject !== undefined ? { subject } : {}),
            ...(keys !== undefined ? { keys } : {}),
          },
          ctx.auth.user.uid,
        )
      ).removed_subscriptions;
      configuration = await registry.getConfiguration();
    } catch (e: unknown) {
      if (isOperationError(e)) throw e;
      console.error("Failed to save the push notification configuration: ", e);
      throw internalError("Failed to save the push notification configuration!");
    }

    const parts: string[] = [];
    if (keys !== undefined) {
      parts.push(
        keysRequest?.action === "generate"
          ? "Generated a new VAPID key pair."
          : "Imported the VAPID key pair.",
      );
      if (removed > 0) {
        parts.push(
          `${devices(removed)} subscribed with the old key ${removed === 1 ? "was" : "were"} removed; turn notifications on again on each.`,
        );
      }
    }
    if (subject !== undefined) parts.push("Saved the VAPID subject.");
    if (!configuration.configured) {
      parts.push(
        configuration.vapid_public_key === null
          ? "Generate or import a key pair to finish setting up push notifications."
          : "Set the subject to finish setting up push notifications.",
      );
    }
    return ctx.json(200, {
      success: true,
      data: configuration,
      message: parts.join(" "),
    });
  },
});

export const removeWebPushConfiguration = defineOperation({
  method: "delete",
  path: "/api/admin/push-notifications/vapid",
  operationId: "removeWebPushConfiguration",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "Turn push notifications off for the deployment",
  description:
    "Forgets the VAPID key pair and subject and removes every device's subscription. Admins' notification preferences are kept.",
  auth: adminAuth(mailServerApiScopes.settingsWrite),
  responses: {
    200: messageResponse("Push notifications are turned off."),
    ...errorResponses({ 500: "Failed to remove the configuration." }),
  },
  handler: async (ctx) => {
    let removed: number;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      removed = (await new WebPushSettingsRegistry(dbh).clear())
        .removed_subscriptions;
    } catch (e: unknown) {
      console.error("Failed to remove the push notification configuration: ", e);
      throw internalError("Failed to remove the push notification configuration!");
    }
    return ctx.json(200, {
      success: true,
      message: `Push notifications are off: the VAPID keys and subject were removed, and ${devices(removed)} unsubscribed.`,
    });
  },
});
