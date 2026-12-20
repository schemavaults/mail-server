import "server-only";

import type { Kysely } from "@schemavaults/dbh";
import type { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import type { MailDatabase } from "./mail-database-type";

/** What one unsubscribe token unsubscribes: one address from one list. */
export interface UnsubscribeTokenTarget {
  mailing_list_id: string;
  email: string;
}

/** A token to store, by its SHA-256 hex digest (never the plaintext). */
export interface NewUnsubscribeToken extends UnsubscribeTokenTarget {
  token_hash: string;
}

/** The outcome of using an unsubscribe token. */
export interface UnsubscribeByTokenResult extends UnsubscribeTokenTarget {
  mailing_list_name: string;
  /** False when the address had already unsubscribed from the list. */
  newly_unsubscribed: boolean;
}

/**
 * Reader/writer for MAILING_LIST_UNSUBSCRIBE_TOKENS (migration 00018), the
 * personal unsubscribe links in mailing-list emails. A token unsubscribes
 * exactly the address and list it was issued for, and never expires.
 */
export class UnsubscribeTokensRegistry {
  private readonly dbh: ServerlessDatabase;

  private get db(): Kysely<MailDatabase> {
    return this.dbh.db;
  }

  public constructor(dbh: ServerlessDatabase) {
    this.dbh = dbh;
  }

  /** Stores tokens, all in one statement. */
  public async createTokens(
    tokens: readonly NewUnsubscribeToken[],
  ): Promise<void> {
    if (tokens.length === 0) return;
    const created_at = Date.now();
    await this.db
      .insertInto("mailing_list_unsubscribe_tokens")
      .values(tokens.map((token) => ({ ...token, created_at })))
      .execute();
  }

  /** The address and list a token was issued for; null for an unknown token. */
  public async findTarget(
    token_hash: string,
  ): Promise<UnsubscribeTokenTarget | null> {
    const row = await this.db
      .selectFrom("mailing_list_unsubscribe_tokens")
      .select(["mailing_list_id", "email"])
      .where("token_hash", "=", token_hash)
      .executeTakeFirst();
    return row ?? null;
  }

  /**
   * Unsubscribes the token's address from the token's list at once, by
   * adding an UNSUBSCRIBE_RECORDS row as POST /api/mailing-lists/unsubscribe
   * does (none is added when the address already has one, so a repeated
   * click or a mail client's retried one-click POST adds nothing). Null for
   * an unknown token.
   */
  public async unsubscribeByTokenHash(
    token_hash: string,
  ): Promise<UnsubscribeByTokenResult | null> {
    const target = await this.findTarget(token_hash);
    if (target === null) return null;

    const list = await this.db
      .selectFrom("mailing_lists")
      .select("name")
      .where("mailing_list_id", "=", target.mailing_list_id)
      .executeTakeFirst();
    if (list === undefined) return null;

    const existing = await this.db
      .selectFrom("unsubscribe_records")
      .select("email")
      .where("mailing_list_id", "=", target.mailing_list_id)
      .where((eb) =>
        eb(eb.fn("lower", ["email"]), "=", target.email.toLowerCase()),
      )
      .executeTakeFirst();
    if (existing === undefined) {
      await this.db
        .insertInto("unsubscribe_records")
        .values({
          mailing_list_id: target.mailing_list_id,
          email: target.email,
          unsubscribe_time: Date.now(),
        })
        .execute();
    }

    return {
      ...target,
      mailing_list_name: list.name,
      newly_unsubscribed: existing === undefined,
    };
  }
}

export default UnsubscribeTokensRegistry;
