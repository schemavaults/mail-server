// Client-safe: the admin notifications page renders these choices, and the
// API validates them. Each admin chooses, per notification topic, whether
// to be notified, at most how often, and (for mailing-list topics) about
// which lists. Stored in PUSH_NOTIFICATION_PREFERENCES (migration 00019).

import { z } from "@/lib/zod-openapi";

/** The kinds of push notification an admin can turn on. */
export const pushNotificationTopicSchema = z
  .enum(["mailing_list_joins"])
  .openapi("PushNotificationTopic", {
    description:
      "A kind of push notification. `mailing_list_joins`: summaries of how many people joined mailing lists.",
  });

export type PushNotificationTopic = z.infer<typeof pushNotificationTopicSchema>;

/** At most how often a summary topic notifies. */
export const pushNotificationFrequencySchema = z
  .enum(["hourly", "daily", "weekly"])
  .openapi("PushNotificationFrequency", {
    description:
      "At most how often a summary is sent: once an hour, a day or a week, and only when there is something new.",
  });

export type PushNotificationFrequency = z.infer<
  typeof pushNotificationFrequencySchema
>;

export const PUSH_NOTIFICATION_FREQUENCIES: readonly PushNotificationFrequency[] =
  pushNotificationFrequencySchema.options;

export const PUSH_NOTIFICATION_FREQUENCY_MS: Record<
  PushNotificationFrequency,
  number
> = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
};

export const PUSH_NOTIFICATION_FREQUENCY_LABELS: Record<
  PushNotificationFrequency,
  string
> = {
  hourly: "At most once an hour",
  daily: "At most once a day",
  weekly: "At most once a week",
};

/**
 * Slack allowed when deciding whether a summary is due, so a scheduler
 * calling the dispatch endpoint every hour (a few seconds early or late)
 * still sends hourly summaries every hour rather than every other hour.
 */
export const DIGEST_SCHEDULE_TOLERANCE_MS = 5 * 60 * 1000;

/** One admin's choices for the mailing-list sign-up summaries. */
export const mailingListJoinsPreferencesSchema = z
  .object({
    enabled: z.boolean().openapi({
      description: "Whether to send this admin mailing-list sign-up summaries.",
    }),
    frequency: pushNotificationFrequencySchema,
    mailing_list_ids: z
      .array(z.string().uuid())
      .nullable()
      .openapi({
        description:
          "The mailing lists to report sign-ups to, or null for every list (including lists created later).",
      }),
    last_notified_at: z.number().nonnegative().nullable().openapi({
      description:
        "Unix epoch milliseconds the last summary was sent, or null if none has been.",
    }),
    updated_at: z.number().nonnegative().nullable().openapi({
      description:
        "Unix epoch milliseconds the preferences were last changed, or null while they are the defaults.",
    }),
  })
  .openapi("MailingListJoinsPushPreferences", {
    description:
      "Push notifications summarizing how many people joined mailing lists: at most one per `frequency`, and only when someone joined.",
  });

export type MailingListJoinsPreferences = z.infer<
  typeof mailingListJoinsPreferencesSchema
>;

/** The preferences of an admin who never changed them: off. */
export const DEFAULT_MAILING_LIST_JOINS_PREFERENCES: MailingListJoinsPreferences =
  {
    enabled: false,
    frequency: "daily",
    mailing_list_ids: null,
    last_notified_at: null,
    updated_at: null,
  };

/** Every topic's preferences for one admin. */
export const pushNotificationPreferencesSchema = z
  .object({
    mailing_list_joins: mailingListJoinsPreferencesSchema,
  })
  .openapi("PushNotificationPreferences", {
    description: "Your push notification preferences, by topic.",
  });

export type PushNotificationPreferences = z.infer<
  typeof pushNotificationPreferencesSchema
>;

/** PATCH body: the topics and fields to change; the rest keep their values. */
export const updatePushNotificationPreferencesBodySchema = z
  .object({
    mailing_list_joins: z
      .object({
        enabled: z.boolean().optional(),
        frequency: pushNotificationFrequencySchema.optional(),
        mailing_list_ids: z
          .array(z.string().uuid())
          .max(500)
          .nullable()
          .optional()
          .openapi({
            description:
              "The mailing lists to report sign-ups to, or null for every list. An empty list reports none.",
          }),
      })
      .strict()
      .optional(),
  })
  .strict()
  .openapi("UpdatePushNotificationPreferencesRequestBody");

export type UpdatePushNotificationPreferencesBody = z.infer<
  typeof updatePushNotificationPreferencesBodySchema
>;
