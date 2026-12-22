// 00019-push-notifications.ts
//
// Web Push notifications for admins (installed app or browser):
//
// - WEB_PUSH_SETTINGS: the deployment's VAPID key pair and subject, managed
//   at /admin/settings, in a single row (web_push_settings_id = 1, which
//   the CHECK enforces). Keys are base64url (public: the 65-byte
//   uncompressed P-256 point; private: the 32-byte scalar). The private key
//   never leaves the server: no API returns it. Push is "configured" once
//   the keys and the subject are all set. Replacing the keys deletes every
//   PUSH_SUBSCRIPTIONS row (browsers subscribed with the old public key).
//
// - PUSH_SUBSCRIPTIONS: one row per browser/device an admin turned
//   notifications on in, keyed by the push service endpoint (unique: one
//   browser profile has one endpoint per server key). user_id is the
//   admin's SchemaVaults user id. Rows the push service reports gone
//   (404/410) are deleted when a send finds out.
//
// - PUSH_NOTIFICATION_PREFERENCES: each admin's choices per notification
//   topic (today only 'mailing_list_joins'): on/off, at most how often
//   ('hourly' | 'daily' | 'weekly'), and which mailing lists
//   (mailing_list_ids, a JSON array of list ids as TEXT like 00012's
//   address arrays; NULL = every list). window_start_at is where the next
//   summary starts counting (set to "now" whenever the topic is turned on,
//   so history is never reported); last_notified_at is when the last
//   summary went out.
//
// Also indexes SUBSCRIBERS.subscribe_time, which the mailing-list sign-up
// summaries count joins by.
//
// Timestamps are BIGINT unix epoch milliseconds, like the other tables.

import { sql } from "@/sql";
import type { Kysely } from "@schemavaults/dbh";

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS WEB_PUSH_SETTINGS (
      web_push_settings_id SMALLINT PRIMARY KEY
        CHECK (web_push_settings_id = 1),
      vapid_public_key     TEXT,
      vapid_private_key    TEXT,
      vapid_subject        TEXT,
      keys_created_at      BIGINT,
      updated_at           BIGINT NOT NULL,
      updated_by_user_id   TEXT NOT NULL,
      CHECK ((vapid_public_key IS NULL) = (vapid_private_key IS NULL))
    );
  `.execute(db);

  await sql`
    CREATE TABLE IF NOT EXISTS PUSH_SUBSCRIPTIONS (
      push_subscription_id UUID PRIMARY KEY,
      user_id              TEXT NOT NULL,
      endpoint             TEXT NOT NULL UNIQUE,
      p256dh               TEXT NOT NULL,
      auth                 TEXT NOT NULL,
      device_label         TEXT,
      expiration_time      BIGINT,
      created_at           BIGINT NOT NULL,
      updated_at           BIGINT NOT NULL,
      last_delivered_at    BIGINT,
      last_failed_at       BIGINT,
      last_failure_reason  TEXT
    );
  `.execute(db);
  await sql`
    CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx
      ON PUSH_SUBSCRIPTIONS (user_id);
  `.execute(db);

  await sql`
    CREATE TABLE IF NOT EXISTS PUSH_NOTIFICATION_PREFERENCES (
      user_id          TEXT NOT NULL,
      topic            TEXT NOT NULL,
      enabled          BOOLEAN NOT NULL,
      frequency        TEXT NOT NULL
        CHECK (frequency IN ('hourly', 'daily', 'weekly')),
      mailing_list_ids TEXT,
      window_start_at  BIGINT NOT NULL,
      last_notified_at BIGINT,
      updated_at       BIGINT NOT NULL,
      PRIMARY KEY (user_id, topic)
    );
  `.execute(db);

  await sql`
    CREATE INDEX IF NOT EXISTS subscribers_subscribe_time_idx
      ON SUBSCRIBERS (subscribe_time);
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP INDEX IF EXISTS subscribers_subscribe_time_idx;`.execute(db);
  await sql`DROP TABLE IF EXISTS PUSH_NOTIFICATION_PREFERENCES;`.execute(db);
  await sql`DROP TABLE IF EXISTS PUSH_SUBSCRIPTIONS;`.execute(db);
  await sql`DROP TABLE IF EXISTS WEB_PUSH_SETTINGS;`.execute(db);
}
