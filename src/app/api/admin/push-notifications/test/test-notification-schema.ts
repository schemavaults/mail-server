// Client-safe: the admin notifications page sends this body and reads the
// report.
import { z } from "@/lib/zod-openapi";

export const sendTestPushNotificationBodySchema = z
  .object({
    push_subscription_id: z.string().uuid().optional().openapi({
      description:
        "Send to this one of your devices only; to all of your devices when omitted.",
    }),
  })
  .strict()
  .openapi("SendTestPushNotificationRequestBody");

export type SendTestPushNotificationBody = z.infer<
  typeof sendTestPushNotificationBodySchema
>;

export const pushDeliveryReportSchema = z
  .object({
    devices: z.number().int().nonnegative().openapi({
      description: "Devices the notification was sent to.",
    }),
    delivered: z.number().int().nonnegative().openapi({
      description: "Devices whose push service accepted it.",
    }),
    failed: z.number().int().nonnegative().openapi({
      description: "Devices it failed for; they are kept and tried next time.",
    }),
    removed: z.number().int().nonnegative().openapi({
      description:
        "Devices whose push service said the subscription is gone; they were removed.",
    }),
  })
  .openapi("PushDeliveryReport");

export type PushDeliveryReportData = z.infer<typeof pushDeliveryReportSchema>;
