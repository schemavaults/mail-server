import { z } from "@/lib/zod-openapi";
import { ianaTimeZoneSchema } from "@/lib/time-zone";

/**
 * A sender identification setting: text (trimmed by the handler), or null
 * to unset it; an empty string unsets it too.
 */
function senderSetting(maxLength: number) {
  return z.string().max(maxLength).nullable().optional();
}

/**
 * Body of PATCH /api/admin/settings: the settings to change. An omitted
 * setting keeps its current value; null resets one to its default.
 * Client-safe, so the /admin/settings page validates with the same schema.
 */

export const updateDeploymentSettingsBodySchema = z
  .object({
    default_time_zone: ianaTimeZoneSchema.nullable().optional().openapi({
      description:
        "IANA time zone for the admin pages' times and email traffic grouping, e.g. `America/New_York`; null resets it to each viewer's browser time zone.",
      example: "America/New_York",
    }),
    sender_business_name: senderSetting(200).openapi({
      description:
        "The business (or person) mailing-list emails come from, shown in every list email's footer and in subscription confirmation requests (CASL sender identification). Null or empty unsets it.",
      example: "Example Widgets",
    }),
    sender_mailing_address: senderSetting(500).openapi({
      description:
        "The sender's postal mailing address; separate lines with newlines. Null or empty unsets it.",
      example: "1 Example Road\nExample City, NS  A0A 0A0\nCanada",
    }),
    sender_contact: senderSetting(320).openapi({
      description:
        "An email address, phone number or website recipients can reach the sender at. Null or empty unsets it.",
      example: "hello@example.com",
    }),
  })
  .openapi("UpdateDeploymentSettingsRequestBody");

export type UpdateDeploymentSettingsRequestBody = z.infer<
  typeof updateDeploymentSettingsBodySchema
>;
