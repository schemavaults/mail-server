import type {
  PushNotificationFrequency,
  PushNotificationTopic,
} from "@/lib/push-notifications/preferences";

/**
 * Kysely row type for PUSH_NOTIFICATION_PREFERENCES (migration 00019): one
 * admin's choices for one notification topic. No row means the defaults
 * (off). PushNotificationPreferencesRegistry is the only reader/writer.
 */
export interface PushNotificationPreferencesTable {
  user_id: string;
  topic: PushNotificationTopic;
  enabled: boolean;
  frequency: PushNotificationFrequency;
  /** JSON array of mailing list ids; null = every list. */
  mailing_list_ids: string | null;
  /** The next summary counts what happened after this moment. */
  window_start_at: number;
  last_notified_at: number | null;
  updated_at: number;
}
