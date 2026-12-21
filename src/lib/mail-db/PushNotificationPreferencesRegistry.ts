import "server-only";

import type { Kysely } from "@schemavaults/dbh";
import type { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import {
  DEFAULT_MAILING_LIST_JOINS_PREFERENCES,
  type MailingListJoinsPreferences,
  type UpdatePushNotificationPreferencesBody,
} from "@/lib/push-notifications/preferences";
import type { MailingListJoinDigestCandidate } from "@/lib/push-notifications/mailing-list-join-digest";
import type { MailDatabase } from "./mail-database-type";

/** A BIGINT millisecond column, which the driver may return as a string. */
function toMillis(value: number | string): number {
  return typeof value === "number" ? value : Number.parseInt(value);
}
function toNullableMillis(value: number | string | null): number | null {
  return value === null ? null : toMillis(value);
}

function parseListIds(value: string | null): string[] | null {
  if (value === null) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : null;
  } catch {
    return null;
  }
}

const MAILING_LIST_JOINS = "mailing_list_joins" as const;

/**
 * Reader/writer for PUSH_NOTIFICATION_PREFERENCES (migration 00019): each
 * admin's notification choices, and where their next summary starts.
 */
export class PushNotificationPreferencesRegistry {
  private readonly dbh: ServerlessDatabase;

  private get db(): Kysely<MailDatabase> {
    return this.dbh.db;
  }

  public constructor(dbh: ServerlessDatabase) {
    this.dbh = dbh;
  }

  /** An admin's sign-up summary preferences (the defaults if never set). */
  public async getMailingListJoins(
    user_id: string,
  ): Promise<MailingListJoinsPreferences> {
    const row = await this.db
      .selectFrom("push_notification_preferences")
      .select([
        "enabled",
        "frequency",
        "mailing_list_ids",
        "last_notified_at",
        "updated_at",
      ])
      .where("user_id", "=", user_id)
      .where("topic", "=", MAILING_LIST_JOINS)
      .executeTakeFirst();
    if (row === undefined) return DEFAULT_MAILING_LIST_JOINS_PREFERENCES;
    return {
      enabled: row.enabled,
      frequency: row.frequency,
      mailing_list_ids: parseListIds(row.mailing_list_ids),
      last_notified_at: toNullableMillis(row.last_notified_at),
      updated_at: toMillis(row.updated_at),
    };
  }

  /**
   * Changes an admin's sign-up summary preferences. Turning summaries on
   * starts the window now, so sign-ups from before are never reported.
   */
  public async updateMailingListJoins(
    user_id: string,
    update: NonNullable<UpdatePushNotificationPreferencesBody["mailing_list_joins"]>,
  ): Promise<MailingListJoinsPreferences> {
    const now = Date.now();
    return await this.db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom("push_notification_preferences")
        .select([
          "enabled",
          "frequency",
          "mailing_list_ids",
          "window_start_at",
          "last_notified_at",
        ])
        .where("user_id", "=", user_id)
        .where("topic", "=", MAILING_LIST_JOINS)
        .forUpdate()
        .executeTakeFirst();
      const wasEnabled = current?.enabled ?? false;
      const enabled = update.enabled ?? wasEnabled;
      const frequency =
        update.frequency ??
        current?.frequency ??
        DEFAULT_MAILING_LIST_JOINS_PREFERENCES.frequency;
      const mailing_list_ids =
        update.mailing_list_ids === undefined
          ? (current?.mailing_list_ids ?? null)
          : update.mailing_list_ids === null
            ? null
            : JSON.stringify([...new Set(update.mailing_list_ids)]);
      const window_start_at =
        enabled && !wasEnabled
          ? now
          : current
            ? toMillis(current.window_start_at)
            : now;
      const values = {
        enabled,
        frequency,
        mailing_list_ids,
        window_start_at,
        updated_at: now,
      };
      await trx
        .insertInto("push_notification_preferences")
        .values({
          user_id,
          topic: MAILING_LIST_JOINS,
          ...values,
          last_notified_at: null,
        })
        .onConflict((oc) => oc.columns(["user_id", "topic"]).doUpdateSet(values))
        .execute();
      return {
        enabled,
        frequency,
        mailing_list_ids: parseListIds(mailing_list_ids),
        last_notified_at: toNullableMillis(current?.last_notified_at ?? null),
        updated_at: now,
      };
    });
  }

  /** Admins with sign-up summaries on and at least one device. */
  public async listMailingListJoinCandidates(): Promise<
    readonly MailingListJoinDigestCandidate[]
  > {
    const rows = await this.db
      .selectFrom("push_notification_preferences as p")
      .select([
        "p.user_id",
        "p.frequency",
        "p.mailing_list_ids",
        "p.window_start_at",
        "p.last_notified_at",
      ])
      .where("p.topic", "=", MAILING_LIST_JOINS)
      .where("p.enabled", "=", true)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom("push_subscriptions as s")
            .select("s.push_subscription_id")
            .whereRef("s.user_id", "=", "p.user_id"),
        ),
      )
      .execute();
    return rows.map((row) => ({
      user_id: row.user_id,
      frequency: row.frequency,
      mailing_list_ids: parseListIds(row.mailing_list_ids),
      window_start_at: toMillis(row.window_start_at),
      last_notified_at: toNullableMillis(row.last_notified_at),
    }));
  }

  /**
   * Claims an admin's sign-up window for a summary sent at `now`: moves
   * the window start to `now` only if it is still `expected_window_start_at`
   * (so two concurrent dispatches never both send).
   */
  public async claimMailingListJoinsWindow(
    user_id: string,
    expected_window_start_at: number,
    now: number,
  ): Promise<boolean> {
    const result = await this.db
      .updateTable("push_notification_preferences")
      .set({ window_start_at: now, last_notified_at: now })
      .where("user_id", "=", user_id)
      .where("topic", "=", MAILING_LIST_JOINS)
      .where("enabled", "=", true)
      .where("window_start_at", "=", expected_window_start_at)
      .executeTakeFirst();
    return Number(result.numUpdatedRows) > 0;
  }
}

export default PushNotificationPreferencesRegistry;
