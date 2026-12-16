// 00017-subscription-consent-records.ts
//
// Records proof of consent for mailing-list subscriptions (CASL: when, for
// what purpose and in what manner consent was given). No IP address or user
// agent is stored.
//
// PENDING_SUBSCRIPTIONS gains a snapshot of what each emailed confirmation
// request showed:
// - consent_request_source: 'join' (the public join form) or
//   'reconfirmation' (an administrator asked an existing member to confirm).
// - consent_list_name / consent_list_description: the list's name and
//   description at the time (the purpose).
// - consent_sender_identification: the sender identification lines shown
//   (business name, mailing address, contact), NULL when none was set.
//
// SUBSCRIBERS gains the consent record, written when the link is confirmed:
// consent_requested_at (when the request was emailed), consent_confirmed_at,
// consent_method ('double_opt_in_email') and the snapshot above. Existing
// rows keep NULLs, meaning the address joined before consent was recorded;
// a later re-confirmation fills them in (the newest confirmation wins).
//
// Timestamps are BIGINT unix epoch milliseconds, like the other tables.

import { sql } from "@/sql";
import type { Kysely } from "@schemavaults/dbh";

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    ALTER TABLE PENDING_SUBSCRIPTIONS
      ADD COLUMN IF NOT EXISTS consent_request_source TEXT
        CHECK (consent_request_source IN ('join', 'reconfirmation')),
      ADD COLUMN IF NOT EXISTS consent_list_name TEXT,
      ADD COLUMN IF NOT EXISTS consent_list_description TEXT,
      ADD COLUMN IF NOT EXISTS consent_sender_identification TEXT;
  `.execute(db);

  await sql`
    ALTER TABLE SUBSCRIBERS
      ADD COLUMN IF NOT EXISTS consent_requested_at BIGINT,
      ADD COLUMN IF NOT EXISTS consent_confirmed_at BIGINT,
      ADD COLUMN IF NOT EXISTS consent_method TEXT
        CHECK (consent_method IN ('double_opt_in_email')),
      ADD COLUMN IF NOT EXISTS consent_request_source TEXT
        CHECK (consent_request_source IN ('join', 'reconfirmation')),
      ADD COLUMN IF NOT EXISTS consent_list_name TEXT,
      ADD COLUMN IF NOT EXISTS consent_list_description TEXT,
      ADD COLUMN IF NOT EXISTS consent_sender_identification TEXT;
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    ALTER TABLE SUBSCRIBERS
      DROP COLUMN IF EXISTS consent_sender_identification,
      DROP COLUMN IF EXISTS consent_list_description,
      DROP COLUMN IF EXISTS consent_list_name,
      DROP COLUMN IF EXISTS consent_request_source,
      DROP COLUMN IF EXISTS consent_method,
      DROP COLUMN IF EXISTS consent_confirmed_at,
      DROP COLUMN IF EXISTS consent_requested_at;
  `.execute(db);

  await sql`
    ALTER TABLE PENDING_SUBSCRIPTIONS
      DROP COLUMN IF EXISTS consent_sender_identification,
      DROP COLUMN IF EXISTS consent_list_description,
      DROP COLUMN IF EXISTS consent_list_name,
      DROP COLUMN IF EXISTS consent_request_source;
  `.execute(db);
}
