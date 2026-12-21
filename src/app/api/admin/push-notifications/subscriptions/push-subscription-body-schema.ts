// Client-safe: the admin notifications page sends this body, built from
// `PushSubscription.toJSON()`.
import { z } from "@/lib/zod-openapi";
import {
  isAllowedPushEndpoint,
  MAX_PUSH_ENDPOINT_LENGTH,
} from "@/lib/web-push/endpoint";
import { pushSubscriptionSummarySchema } from "@/lib/mail-db/push-subscriptions-table";

const base64UrlKey = z
  .string()
  .max(200)
  .regex(/^[A-Za-z0-9_\-+/]+={0,2}$/, "Must be base64url.");

export const savePushSubscriptionBodySchema = z
  .object({
    endpoint: z
      .string()
      .max(MAX_PUSH_ENDPOINT_LENGTH)
      .refine(isAllowedPushEndpoint, {
        message: "The endpoint must be an https URL of a push service.",
      })
      .openapi({
        description:
          "The browser's push service endpoint (`PushSubscription.endpoint`): an https URL on a public host name.",
      }),
    expirationTime: z.number().nonnegative().nullable().optional().openapi({
      description:
        "When the browser says the subscription expires (`PushSubscription.expirationTime`), usually null.",
    }),
    keys: z
      .object({
        p256dh: base64UrlKey.openapi({
          description: "The browser's P-256 public key (65 bytes, base64url).",
        }),
        auth: base64UrlKey.openapi({
          description: "The browser's authentication secret (16 bytes, base64url).",
        }),
      })
      .openapi({ description: "`PushSubscription.toJSON().keys`." }),
    device_label: z.string().trim().max(100).nullable().optional().openapi({
      description:
        'A label for the device in your device list, e.g. "Chrome on macOS". Keeps the stored label when omitted.',
    }),
  })
  .openapi("SavePushSubscriptionRequestBody");

export type SavePushSubscriptionBody = z.infer<
  typeof savePushSubscriptionBodySchema
>;

/** GET /api/admin/push-notifications/subscriptions's data. */
export const pushSubscriptionsListSchema = z
  .object({
    vapid_public_key: z.string().nullable().openapi({
      description:
        "The key to subscribe with (`applicationServerKey`), or null while push notifications are not configured for the deployment.",
    }),
    subscriptions: z.array(pushSubscriptionSummarySchema),
  })
  .openapi("PushSubscriptionsList");

export type PushSubscriptionsList = z.infer<typeof pushSubscriptionsListSchema>;
