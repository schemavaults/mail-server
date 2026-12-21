import "server-only";

import {
  sendWebPushNotification,
  type SendWebPushOptions,
  type WebPushSendResult,
  type WebPushSubscriptionTarget,
} from "@/lib/web-push/send";
import type { VapidCredentials } from "@/lib/web-push/vapid";
import {
  pushNotificationPayloadSchema,
  type PushNotificationPayload,
} from "./notification-payload";

/** A stored subscription, with the keys a send needs. */
export interface StoredPushTarget extends WebPushSubscriptionTarget {
  push_subscription_id: string;
}

/**
 * Where an admin's devices are kept (PushSubscriptionsRegistry; tests use
 * fakes): which to send to, and what each send found out.
 */
export interface PushSubscriptionStore {
  listTargets(
    user_id: string,
    push_subscription_id?: string,
  ): Promise<readonly StoredPushTarget[]>;
  recordDelivered(ids: readonly string[], at: number): Promise<void>;
  recordFailed(
    failures: readonly { push_subscription_id: string; reason: string }[],
    at: number,
  ): Promise<void>;
  remove(ids: readonly string[]): Promise<void>;
}

/** How one notification fared across an admin's devices. */
export interface PushDeliveryReport {
  /** Devices it was sent to. */
  devices: number;
  /** Devices whose push service accepted it. */
  delivered: number;
  /** Devices it failed for (they are kept and tried next time). */
  failed: number;
  /** Devices the push service said are gone; they were forgotten. */
  removed: number;
}

export type SendWebPush = (
  subscription: WebPushSubscriptionTarget,
  payload: string,
  credentials: VapidCredentials,
  options: SendWebPushOptions,
) => Promise<WebPushSendResult>;

export interface DeliverToUserOptions {
  store: PushSubscriptionStore;
  credentials: VapidCredentials;
  user_id: string;
  /** Only this one of the admin's devices; all of them when omitted. */
  push_subscription_id?: string;
  notification: PushNotificationPayload;
  push: Pick<SendWebPushOptions, "ttlSeconds" | "urgency" | "topic">;
  /** Defaults to {@link sendWebPushNotification}; tests inject one. */
  send?: SendWebPush;
  now?: () => number;
}

/** Longest failure reason stored for a device. */
const MAX_FAILURE_REASON_LENGTH = 500;

/**
 * Sends one notification to an admin's devices (all at once) and records
 * the outcome on each: delivered, failed (kept), or gone (deleted). Errors
 * recording an outcome are logged, never thrown: the messages already left.
 */
export async function deliverToUser({
  store,
  credentials,
  user_id,
  push_subscription_id,
  notification,
  push,
  send = sendWebPushNotification,
  now = Date.now,
}: DeliverToUserOptions): Promise<PushDeliveryReport> {
  const payload = JSON.stringify(
    pushNotificationPayloadSchema.parse(notification),
  );
  const targets = await store.listTargets(user_id, push_subscription_id);
  const results = await Promise.all(
    targets.map(async (target) => ({
      target,
      result: await send(target, payload, credentials, push),
    })),
  );

  const delivered: string[] = [];
  const failed: { push_subscription_id: string; reason: string }[] = [];
  const gone: string[] = [];
  for (const { target, result } of results) {
    if (result.outcome === "delivered") {
      delivered.push(target.push_subscription_id);
    } else if (result.outcome === "gone") {
      gone.push(target.push_subscription_id);
    } else {
      const reason = result.message.slice(0, MAX_FAILURE_REASON_LENGTH);
      failed.push({ push_subscription_id: target.push_subscription_id, reason });
      console.warn(
        `Push notification to device ${target.push_subscription_id} failed: ${reason}`,
      );
    }
  }

  const at = now();
  await Promise.all([
    delivered.length > 0 ? store.recordDelivered(delivered, at) : null,
    failed.length > 0 ? store.recordFailed(failed, at) : null,
    gone.length > 0 ? store.remove(gone) : null,
  ]).catch((e: unknown) => {
    console.error("Failed to record push notification outcomes: ", e);
  });

  return {
    devices: targets.length,
    delivered: delivered.length,
    failed: failed.length,
    removed: gone.length,
  };
}
