// Client-safe: the JSON every push message carries, which the service
// worker (public/sw.js) turns into a notification. Keep the two in step.

import { z } from "@/lib/zod-openapi";

export const pushNotificationPayloadSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().max(1000),
  /** Same-origin path opened when the notification is clicked. */
  url: z
    .string()
    .startsWith("/")
    .refine((value) => !value.startsWith("//"), "Must be a same-origin path."),
  /**
   * Notifications with the same tag replace each other on the device
   * instead of piling up.
   */
  tag: z.string().min(1).max(64).optional(),
  /** Whether a replacing notification alerts again (sound/vibration). */
  renotify: z.boolean().optional(),
  /** Unix epoch milliseconds the notification is about. */
  timestamp: z.number().nonnegative().optional(),
});

export type PushNotificationPayload = z.infer<
  typeof pushNotificationPayloadSchema
>;
