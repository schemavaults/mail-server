// 00018-mailing-list-unsubscribe-tokens.ts
//
// Adds MAILING_LIST_UNSUBSCRIBE_TOKENS: the personal unsubscribe links in
// mailing-list emails. Every email sent to a list member carries a fresh
// random token; its row maps the token to exactly one address on exactly one
// list, so a link can only ever unsubscribe that address from that list.
// Plaintext tokens are NEVER persisted, only a SHA-256 hex digest (like
// PENDING_SUBSCRIPTIONS.token_hash). Tokens never expire: CASL requires an
// unsubscribe link to keep working for at least 60 days after sending.
// Rows go away with their list (ON DELETE CASCADE).

import { sql } from "@/sql";
import type { Kysely } from "@schemavaults/dbh";

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS MAILING_LIST_UNSUBSCRIBE_TOKENS (
      token_hash      TEXT PRIMARY KEY,
      mailing_list_id UUID NOT NULL REFERENCES MAILING_LISTS(mailing_list_id) ON DELETE CASCADE,
      email           TEXT NOT NULL,
      created_at      BIGINT NOT NULL
    );
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP TABLE IF EXISTS MAILING_LIST_UNSUBSCRIBE_TOKENS;`.execute(db);
}
