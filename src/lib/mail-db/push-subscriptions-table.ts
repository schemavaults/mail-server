import { z } from "@/lib/zod-openapi";

/**
 * Kysely row type for PUSH_SUBSCRIPTIONS (migration 00019): one row per
 * browser/device an admin turned push notifications on in, keyed by its
 * push service endpoint. PushSubscriptionsRegistry is the only
 * reader/writer.
 */
export interface PushSubscriptionsTable {
  push_subscription_id: string;
  /** The admin's SchemaVaults user id. */
  user_id: string;
  endpoint: string;
  /** The browser's P-256 public key (base64url). */
  p256dh: string;
  /** The browser's 16-byte authentication secret (base64url). */
  auth: string;
  /** Shown in the admin's device list, e.g. "Chrome on macOS". */
  device_label: string | null;
  /** When the browser said the subscription expires (usually null). */
  expiration_time: number | null;
  created_at: number;
  updated_at: number;
  last_delivered_at: number | null;
  last_failed_at: number | null;
  last_failure_reason: string | null;
}

/** A device as its admin sees it: never the endpoint's keys. */
export const pushSubscriptionSummarySchema = z
  .object({
    push_subscription_id: z.string().uuid(),
    device_label: z.string().nullable().openapi({
      description: 'A label for the device, e.g. "Chrome on macOS".',
    }),
    endpoint_origin: z.string().openapi({
      description:
        "The origin of the device's push service (e.g. `https://fcm.googleapis.com`); the full endpoint is a secret and never returned.",
    }),
    created_at: z.number().nonnegative(),
    updated_at: z.number().nonnegative(),
    last_delivered_at: z.number().nonnegative().nullable().openapi({
      description:
        "Unix epoch milliseconds a notification was last accepted for this device, or null.",
    }),
    last_failed_at: z.number().nonnegative().nullable(),
    last_failure_reason: z.string().nullable(),
  })
  .openapi("PushSubscriptionSummary", {
    description: "A device that receives your push notifications.",
  });

export type PushSubscriptionSummary = z.infer<
  typeof pushSubscriptionSummarySchema
>;
