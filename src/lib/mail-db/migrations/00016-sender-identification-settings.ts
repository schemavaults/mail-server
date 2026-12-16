// 00016-sender-identification-settings.ts
//
// Adds the sender identification settings to DEPLOYMENT_SETTINGS (00015's
// single row): who mailing-list emails come from, as Canada's anti-spam law
// (CASL) requires every commercial email and every request for consent to
// say. Admins set them at /admin/settings. All NULL by default: nothing is
// invented. While any is NULL, real sends to PUBLIC mailing lists are
// refused (private lists, such as an internal admins list, keep working).
//
// - sender_business_name: the business (or person) sending the mail.
// - sender_mailing_address: a postal mailing address (may span lines).
// - sender_contact: an email address, phone number or website.

import { sql } from "@/sql";
import type { Kysely } from "@schemavaults/dbh";

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    ALTER TABLE DEPLOYMENT_SETTINGS
      ADD COLUMN IF NOT EXISTS sender_business_name   TEXT,
      ADD COLUMN IF NOT EXISTS sender_mailing_address TEXT,
      ADD COLUMN IF NOT EXISTS sender_contact         TEXT;
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    ALTER TABLE DEPLOYMENT_SETTINGS
      DROP COLUMN IF EXISTS sender_contact,
      DROP COLUMN IF EXISTS sender_mailing_address,
      DROP COLUMN IF EXISTS sender_business_name;
  `.execute(db);
}
