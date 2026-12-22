import { z } from "@/lib/zod-openapi";

/** The fixed primary key of the single WEB_PUSH_SETTINGS row. */
export const WEB_PUSH_SETTINGS_ROW_ID = 1;

/**
 * Kysely row type for WEB_PUSH_SETTINGS (migration 00019): the deployment's
 * VAPID key pair and subject, in a single row (id 1). No row means push
 * notifications were never set up. WebPushSettingsRegistry is the only
 * reader/writer, and the only code that ever reads `vapid_private_key`.
 */
export interface WebPushSettingsTable {
  web_push_settings_id: number;
  /** base64url 65-byte uncompressed P-256 point; null = no keys yet. */
  vapid_public_key: string | null;
  /** base64url 32-byte private scalar; null exactly when the public key is. */
  vapid_private_key: string | null;
  /** `mailto:` address or `https:` URL; null = not set. */
  vapid_subject: string | null;
  keys_created_at: number | null;
  updated_at: number;
  updated_by_user_id: string;
}

/**
 * The push notification configuration admins see: never the private key.
 */
export const webPushConfigurationSchema = z
  .object({
    configured: z.boolean().openapi({
      description:
        "Whether push notifications can be sent: a VAPID key pair and a subject are both set.",
    }),
    vapid_public_key: z.string().nullable().openapi({
      description:
        "The VAPID public key browsers subscribe with (base64url, 65-byte uncompressed P-256 point), or null while no key pair is set. The private key is never returned.",
      example:
        "BNbxGYNMhEIi9zrneh7mqV4oUanjLUK3m-mYZBc62frMKrEoMk88r3Lk596T0ck9xlT-aok0d4o5DXRYUHAaE5o",
    }),
    vapid_subject: z.string().nullable().openapi({
      description:
        "How push services can contact this deployment's operator: a `mailto:` address or `https:` URL, or null while unset.",
      example: "mailto:support@example.com",
    }),
    keys_created_at: z.number().nonnegative().nullable().openapi({
      description:
        "Unix epoch milliseconds the current key pair was generated or imported, or null.",
    }),
    updated_at: z.number().nonnegative().nullable().openapi({
      description:
        "Unix epoch milliseconds an admin last changed the configuration, or null if none ever did.",
    }),
    subscription_count: z.number().int().nonnegative().openapi({
      description:
        "How many devices (of every admin) currently receive push notifications.",
    }),
  })
  .openapi("WebPushConfiguration", {
    description:
      "The deployment's Web Push (VAPID) configuration, without the private key.",
  });

export type WebPushConfiguration = z.infer<typeof webPushConfigurationSchema>;

/** The configuration of a deployment where push was never set up. */
export const UNCONFIGURED_WEB_PUSH: WebPushConfiguration = {
  configured: false,
  vapid_public_key: null,
  vapid_subject: null,
  keys_created_at: null,
  updated_at: null,
  subscription_count: 0,
};
