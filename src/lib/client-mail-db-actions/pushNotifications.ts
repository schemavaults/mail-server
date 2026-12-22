import type { ApiServerId } from "@schemavaults/app-definitions";
import type { ISchemaVaultsAuthClient } from "@schemavaults/auth-react-provider";
import type { WebPushConfiguration } from "@/lib/mail-db/web-push-settings-table";
import type { PushSubscriptionSummary } from "@/lib/mail-db/push-subscriptions-table";
import type {
  PushNotificationPreferences,
  UpdatePushNotificationPreferencesBody,
} from "@/lib/push-notifications/preferences";
import type { UpdateWebPushConfigurationBody } from "@/app/api/admin/push-notifications/vapid/update-vapid-body-schema";
import type {
  PushSubscriptionsList,
  SavePushSubscriptionBody,
} from "@/app/api/admin/push-notifications/subscriptions/push-subscription-body-schema";
import type {
  PushDeliveryReportData,
  SendTestPushNotificationBody,
} from "@/app/api/admin/push-notifications/test/test-notification-schema";

/**
 * Browser-side calls to the push notification API
 * (/api/admin/push-notifications/*), authenticated with the signed-in
 * admin's access token.
 */

interface ApiResult<T> {
  data: T;
  message: string | null;
}

interface CallOptions {
  method: "GET" | "PUT" | "POST" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  /** Thrown when the response carries no message of its own. */
  failure: string;
}

async function call(
  { method, path, body, failure }: CallOptions,
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<{ data: unknown; message: string | null }> {
  const accessToken = await auth.acquireAccessToken({ audience: app_id });
  const response = await fetch(path, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken.token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const parsed: unknown = await response.json().catch(() => null);
  const record =
    typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  const message =
    record && typeof record.message === "string" ? record.message : null;
  if (!response.ok || !record || record.success !== true) {
    throw new Error(message ?? failure);
  }
  return { data: record.data, message };
}

async function callForData<T>(
  options: CallOptions,
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<ApiResult<T>> {
  const { data, message } = await call(options, auth, app_id);
  if (typeof data !== "object" || data === null) {
    throw new Error(options.failure);
  }
  return { data: data as T, message };
}

const VAPID_PATH = "/api/admin/push-notifications/vapid";
const SUBSCRIPTIONS_PATH = "/api/admin/push-notifications/subscriptions";
const PREFERENCES_PATH = "/api/admin/push-notifications/preferences";
const TEST_PATH = "/api/admin/push-notifications/test";

export async function updateWebPushConfiguration(
  update: UpdateWebPushConfigurationBody,
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<ApiResult<WebPushConfiguration>> {
  return callForData<WebPushConfiguration>(
    {
      method: "PUT",
      path: VAPID_PATH,
      body: update,
      failure: "Failed to save the push notification configuration!",
    },
    auth,
    app_id,
  );
}

export async function removeWebPushConfiguration(
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<string | null> {
  const { message } = await call(
    {
      method: "DELETE",
      path: VAPID_PATH,
      failure: "Failed to turn push notifications off!",
    },
    auth,
    app_id,
  );
  return message;
}

export async function listPushSubscriptions(
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<PushSubscriptionsList> {
  return (
    await callForData<PushSubscriptionsList>(
      {
        method: "GET",
        path: SUBSCRIPTIONS_PATH,
        failure: "Failed to load your push notification devices!",
      },
      auth,
      app_id,
    )
  ).data;
}

export async function savePushSubscription(
  subscription: SavePushSubscriptionBody,
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<PushSubscriptionSummary> {
  return (
    await callForData<PushSubscriptionSummary>(
      {
        method: "POST",
        path: SUBSCRIPTIONS_PATH,
        body: subscription,
        failure: "Failed to turn notifications on for this device!",
      },
      auth,
      app_id,
    )
  ).data;
}

export async function removePushSubscription(
  push_subscription_id: string,
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<void> {
  await call(
    {
      method: "DELETE",
      path: `${SUBSCRIPTIONS_PATH}/${encodeURIComponent(push_subscription_id)}`,
      failure: "Failed to remove the device!",
    },
    auth,
    app_id,
  );
}

export async function sendTestPushNotification(
  body: SendTestPushNotificationBody,
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<ApiResult<PushDeliveryReportData>> {
  return callForData<PushDeliveryReportData>(
    {
      method: "POST",
      path: TEST_PATH,
      body,
      failure: "Failed to send the test notification!",
    },
    auth,
    app_id,
  );
}

export async function updatePushNotificationPreferences(
  update: UpdatePushNotificationPreferencesBody,
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<ApiResult<PushNotificationPreferences>> {
  return callForData<PushNotificationPreferences>(
    {
      method: "PATCH",
      path: PREFERENCES_PATH,
      body: update,
      failure: "Failed to save your notification preferences!",
    },
    auth,
    app_id,
  );
}
