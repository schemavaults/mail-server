import "server-only";

import type { Kysely } from "@schemavaults/dbh";
import type { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import type { VapidCredentials, VapidKeyPair } from "@/lib/web-push/vapid";
import type { MailDatabase } from "./mail-database-type";
import {
  UNCONFIGURED_WEB_PUSH,
  WEB_PUSH_SETTINGS_ROW_ID,
  type WebPushConfiguration,
} from "./web-push-settings-table";

/** A BIGINT millisecond column, which the driver may return as a string. */
function toNullableMillis(value: number | string | null): number | null {
  if (value === null) return null;
  return typeof value === "number" ? value : Number.parseInt(value);
}

/**
 * Reader/writer for WEB_PUSH_SETTINGS (migration 00019): the deployment's
 * VAPID key pair and subject. The private key is read only by
 * {@link getSendingCredentials}, for signing push requests; nothing returns
 * it to a client.
 */
export class WebPushSettingsRegistry {
  private readonly dbh: ServerlessDatabase;

  private get db(): Kysely<MailDatabase> {
    return this.dbh.db;
  }

  public constructor(dbh: ServerlessDatabase) {
    this.dbh = dbh;
  }

  /** The configuration admins see (no private key). */
  public async getConfiguration(): Promise<WebPushConfiguration> {
    const row = await this.db
      .selectFrom("web_push_settings")
      .select([
        "vapid_public_key",
        "vapid_subject",
        "keys_created_at",
        "updated_at",
      ])
      .where("web_push_settings_id", "=", WEB_PUSH_SETTINGS_ROW_ID)
      .executeTakeFirst();
    const subscription_count = await this.countSubscriptions();
    if (row === undefined) {
      return { ...UNCONFIGURED_WEB_PUSH, subscription_count };
    }
    return {
      configured: row.vapid_public_key !== null && row.vapid_subject !== null,
      vapid_public_key: row.vapid_public_key,
      vapid_subject: row.vapid_subject,
      keys_created_at: toNullableMillis(row.keys_created_at),
      updated_at: toNullableMillis(row.updated_at),
      subscription_count,
    };
  }

  /** The VAPID public key browsers subscribe with; null while unset. */
  public async getPublicKey(): Promise<string | null> {
    const row = await this.db
      .selectFrom("web_push_settings")
      .select(["vapid_public_key", "vapid_subject"])
      .where("web_push_settings_id", "=", WEB_PUSH_SETTINGS_ROW_ID)
      .executeTakeFirst();
    // Only offered once push can actually be sent.
    return row?.vapid_subject ? row.vapid_public_key : null;
  }

  /** What signing a push request takes; null until fully configured. */
  public async getSendingCredentials(): Promise<VapidCredentials | null> {
    const row = await this.db
      .selectFrom("web_push_settings")
      .select(["vapid_public_key", "vapid_private_key", "vapid_subject"])
      .where("web_push_settings_id", "=", WEB_PUSH_SETTINGS_ROW_ID)
      .executeTakeFirst();
    if (!row?.vapid_public_key || !row.vapid_private_key || !row.vapid_subject) {
      return null;
    }
    return {
      publicKey: row.vapid_public_key,
      privateKey: row.vapid_private_key,
      subject: row.vapid_subject,
    };
  }

  public async countSubscriptions(): Promise<number> {
    const row = await this.db
      .selectFrom("push_subscriptions")
      .select((eb) => eb.fn.countAll<number | string>().as("count"))
      .executeTakeFirst();
    return Number(row?.count ?? 0);
  }

  /**
   * Saves the subject and/or a new key pair (already validated). New keys
   * make every existing browser subscription useless (they were made with
   * the old public key), so those are deleted in the same transaction;
   * returns how many were.
   */
  public async update(
    update: { subject?: string; keys?: VapidKeyPair },
    updated_by_user_id: string,
  ): Promise<{ removed_subscriptions: number }> {
    const now = Date.now();
    return await this.db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom("web_push_settings")
        .select([
          "vapid_public_key",
          "vapid_private_key",
          "vapid_subject",
          "keys_created_at",
        ])
        .where("web_push_settings_id", "=", WEB_PUSH_SETTINGS_ROW_ID)
        .executeTakeFirst();
      const keysChanged =
        update.keys !== undefined &&
        update.keys.publicKey !== current?.vapid_public_key;
      const values = {
        vapid_public_key: update.keys?.publicKey ?? current?.vapid_public_key ?? null,
        vapid_private_key:
          update.keys?.privateKey ?? current?.vapid_private_key ?? null,
        vapid_subject: update.subject ?? current?.vapid_subject ?? null,
        keys_created_at: keysChanged
          ? now
          : toNullableMillis(current?.keys_created_at ?? null),
        updated_at: now,
        updated_by_user_id,
      };
      await trx
        .insertInto("web_push_settings")
        .values({ web_push_settings_id: WEB_PUSH_SETTINGS_ROW_ID, ...values })
        .onConflict((oc) => oc.column("web_push_settings_id").doUpdateSet(values))
        .execute();
      if (!keysChanged) return { removed_subscriptions: 0 };
      const deleted = await trx.deleteFrom("push_subscriptions").executeTakeFirst();
      return { removed_subscriptions: Number(deleted.numDeletedRows) };
    });
  }

  /**
   * Turns push notifications off for the deployment: forgets the keys and
   * subject and every browser subscription. Returns how many were deleted.
   */
  public async clear(): Promise<{ removed_subscriptions: number }> {
    return await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom("web_push_settings").execute();
      const deleted = await trx.deleteFrom("push_subscriptions").executeTakeFirst();
      return { removed_subscriptions: Number(deleted.numDeletedRows) };
    });
  }
}

export default WebPushSettingsRegistry;
