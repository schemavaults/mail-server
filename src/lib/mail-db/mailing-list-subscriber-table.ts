import type {
  ColumnType,
  Generated,
  Insertable,
  JSONColumnType,
  Selectable,
  Updateable,
} from "@schemavaults/dbh";
import { z } from "@/lib/zod-openapi";

export const mailingListSubscriberTableRowSchema = z
  .object({
    mailing_list_id: z.string().uuid(),
    subscribe_time: z.number().nonnegative().openapi({
      description: "Subscription time as a Unix timestamp in milliseconds.",
    }),
    email: z.string().email(),
    // The consent record (migration 00017), set when the address confirmed
    // an emailed confirmation request; all null for addresses that joined
    // before consent was recorded. See @/lib/mailing-list-compliance/consent.
    consent_requested_at: z.number().nonnegative().nullable().optional(),
    consent_confirmed_at: z.number().nonnegative().nullable().optional(),
    consent_method: z.enum(["double_opt_in_email"]).nullable().optional(),
    consent_request_source: z
      .enum(["join", "reconfirmation"])
      .nullable()
      .optional(),
    consent_list_name: z.string().nullable().optional(),
    consent_list_description: z.string().nullable().optional(),
    consent_sender_identification: z.string().nullable().optional(),
  })
  .openapi("MailingListSubscriber");

export type MailingListSubscriberTable = z.infer<
  typeof mailingListSubscriberTableRowSchema
>;

export type MailingListSubscriber = Selectable<MailingListSubscriberTable>;
export type NewMailingListSubscriber = Insertable<MailingListSubscriberTable>;
export type MailingListSubscriberUpdate =
  Updateable<MailingListSubscriberTable>;
