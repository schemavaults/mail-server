import "server-only";

import { isOperationError } from "@schemavaults/openapi-operations";
import { defineOperation } from "@/lib/api/define-operation";
import { adminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { conflict, internalError, notFound } from "@/lib/api/errors";
import { dataMessageResponse, errorResponses } from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import { PushSubscriptionsRegistry, WebPushSettingsRegistry } from "@/lib/mail-db";
import { getBrandConfig } from "@/lib/branding";
import { deliverToUser, type PushDeliveryReport } from "@/lib/push-notifications/deliver";
import {
  pushDeliveryReportSchema,
  sendTestPushNotificationBodySchema,
} from "./test-notification-schema";

/** Notification tag of test notifications (each replaces the last). */
const TEST_NOTIFICATION_TAG = "test-notification";

function devices(count: number): string {
  return count === 1 ? "1 device" : `${count} devices`;
}

/** The toast-style summary of a test send. */
function describeTestDelivery(report: PushDeliveryReport): string {
  const parts = [`Sent to ${devices(report.delivered)}.`];
  if (report.failed > 0) {
    parts.push(
      `${devices(report.failed)} could not be reached (see the device list for why).`,
    );
  }
  if (report.removed > 0) {
    parts.push(
      `${devices(report.removed)} had unsubscribed and ${report.removed === 1 ? "was" : "were"} removed.`,
    );
  }
  return parts.join(" ");
}

export const sendTestPushNotification = defineOperation({
  method: "post",
  path: "/api/admin/push-notifications/test",
  operationId: "sendTestPushNotification",
  tags: [OPENAPI_TAGS.adminPushNotifications],
  summary: "Send yourself a test notification",
  description:
    "Sends a test push notification to all of your devices, or to one. Devices whose push service says they are gone are removed.",
  auth: adminAuth(mailServerApiScopes.notificationsWrite),
  request: {
    body: {
      contentType: "application/json",
      schema: sendTestPushNotificationBodySchema,
      lenientContentType: true,
    },
  },
  responses: {
    200: dataMessageResponse(
      "How the notification fared on each device.",
      pushDeliveryReportSchema,
    ),
    ...errorResponses({
      404: "You have no devices with push notifications on (or none with that ID).",
      409: "Push notifications are not configured for this deployment.",
      500: "Failed to send the notification.",
    }),
  },
  handler: async (ctx) => {
    const { push_subscription_id } = ctx.body;
    const brand = getBrandConfig();
    let report: PushDeliveryReport;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const credentials = await new WebPushSettingsRegistry(
        dbh,
      ).getSendingCredentials();
      if (credentials === null) {
        throw conflict(
          "Push notifications are not set up for this deployment yet. An admin can set them up in Settings.",
          "push_not_configured",
        );
      }
      report = await deliverToUser({
        store: new PushSubscriptionsRegistry(dbh),
        credentials,
        user_id: ctx.auth.user.uid,
        ...(push_subscription_id !== undefined ? { push_subscription_id } : {}),
        notification: {
          title: "Test notification",
          body: `Push notifications from ${brand.name} Mail are working.`,
          url: "/admin/notifications",
          tag: TEST_NOTIFICATION_TAG,
          renotify: true,
          timestamp: Date.now(),
        },
        // Only useful right away.
        push: { ttlSeconds: 5 * 60, urgency: "high" },
      });
    } catch (e: unknown) {
      if (isOperationError(e)) throw e;
      console.error("Failed to send a test push notification: ", e);
      throw internalError("Failed to send the test notification!");
    }
    if (report.devices === 0) {
      throw notFound(
        push_subscription_id !== undefined
          ? "You have no push notification device with that ID."
          : "Turn push notifications on for a device first.",
        "no_push_devices",
      );
    }
    return ctx.json(200, {
      success: true,
      data: report,
      message: describeTestDelivery(report),
    });
  },
});
