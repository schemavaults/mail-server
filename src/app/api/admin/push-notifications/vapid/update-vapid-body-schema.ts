// Client-safe: the admin settings page sends this body.
import { z } from "@/lib/zod-openapi";
import { vapidSubjectSchema } from "@/lib/web-push/vapid";

export const updateWebPushConfigurationBodySchema = z
  .object({
    subject: vapidSubjectSchema.optional(),
    keys: z
      .discriminatedUnion("action", [
        z
          .object({ action: z.literal("generate") })
          .strict()
          .openapi({ description: "Generate a new key pair on the server." }),
        z
          .object({
            action: z.literal("import"),
            public_key: z.string().trim().min(1).max(200).openapi({
              description:
                "The VAPID public key: base64url of the 65-byte uncompressed P-256 point (what `web-push generate-vapid-keys` prints as the public key).",
            }),
            private_key: z.string().trim().min(1).max(200).openapi({
              description:
                "The VAPID private key: base64url of the 32-byte private scalar.",
            }),
          })
          .strict()
          .openapi({
            description:
              "Use an existing key pair, e.g. one this deployment used before.",
          }),
      ])
      .optional()
      .openapi({
        description:
          "Replace the key pair. Every device's subscription was made with the old public key, so all of them are removed: each admin turns notifications on again.",
      }),
  })
  .strict()
  .openapi("UpdateWebPushConfigurationRequestBody");

export type UpdateWebPushConfigurationBody = z.infer<
  typeof updateWebPushConfigurationBodySchema
>;
