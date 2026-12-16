import type { Insertable, Selectable, Updateable } from "@schemavaults/dbh";
import z from "zod";
import { CONSENT_REQUEST_SOURCES } from "@/lib/mailing-list-compliance/consent";

export const pendingSubscriptionRowSchema = z.object({
  pending_subscription_id: z.string().uuid(),
  mailing_list_id: z.string().uuid(),
  email: z.string().email(),
  token_hash: z.string().min(1),
  created_at: z.number().nonnegative(),
  expires_at: z.number().nonnegative(),
  confirmed_at: z.number().nonnegative().nullable(),
  // What the emailed confirmation request showed (migration 00017; null on
  // requests made before it). Copied onto SUBSCRIBERS as the consent record
  // when the request is confirmed.
  consent_request_source: z.enum(CONSENT_REQUEST_SOURCES).nullable(),
  consent_list_name: z.string().nullable(),
  consent_list_description: z.string().nullable(),
  consent_sender_identification: z.string().nullable(),
});

export type PendingSubscriptionsTable = z.infer<
  typeof pendingSubscriptionRowSchema
>;

export type PendingSubscription = Selectable<PendingSubscriptionsTable>;
export type NewPendingSubscription = Insertable<PendingSubscriptionsTable>;
export type PendingSubscriptionUpdate = Updateable<PendingSubscriptionsTable>;
