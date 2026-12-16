/**
 * Kysely row type for MAILING_LIST_UNSUBSCRIBE_TOKENS (migration 00018): one
 * row per personal unsubscribe link sent in a mailing-list email. Only the
 * token's SHA-256 is stored; a token unsubscribes exactly `email` from
 * exactly `mailing_list_id`, and never expires. UnsubscribeTokensRegistry is
 * the only reader/writer.
 */
export interface MailingListUnsubscribeTokensTable {
  token_hash: string;
  mailing_list_id: string;
  email: string;
  created_at: number;
}
