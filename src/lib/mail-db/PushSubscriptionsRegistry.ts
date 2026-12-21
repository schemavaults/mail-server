import "server-only";

import type { Kysely, Selectable } from "@schemavaults/dbh";
import type { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import type {
  PushSubscriptionStore,
  StoredPushTarget,
} from "@/lib/push-notifications/deliver";
import type { MailDatabase } from "./mail-database-type";
import type {
  PushSubscriptionSummary,
  PushSubscriptionsTable,
} from "./push-subscriptions-table";

/** A BIGINT millisecond column, which the driver may return as a string. */
function toMillis(value: number | string): number {
  return typeof value === "number" ? value : Number.parseInt(value);
}
function toNullableMillis(value: number | string | null): number | null {
  return value === null ? null : toMillis(value);
}

function endpointOrigin(endpoint: string): string {
  try {
    return new URL(endpoint).origin;
  } catch {
    return "unknown";
  }
}

const SUMMARY_COLUMNS = [
  "push_subscription_id",
  "device_label",
  "endpoint",
  "created_at",
  "updated_at",
  "last_delivered_at",
  "last_failed_at",
  "last_failure_reason",
] as const;

type SummaryRow = Pick<
  Selectable<PushSubscriptionsTable>,
  (typeof SUMMARY_COLUMNS)[number]
>;

function toSummary(row: SummaryRow): PushSubscriptionSummary {
  return {
    push_subscription_id: row.push_subscription_id,
    device_label: row.device_label,
    endpoint_origin: endpointOrigin(row.endpoint),
    created_at: toMillis(row.created_at),
    updated_at: toMillis(row.updated_at),
    last_delivered_at: toNullableMillis(row.last_delivered_at),
    last_failed_at: toNullableMillis(row.last_failed_at),
    last_failure_reason: row.last_failure_reason,
  };
}

/** A browser subscription to save for an admin. */
export interface SavePushSubscriptionInput {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label: string | null;
  expiration_time: number | null;
}

/**
 * Reader/writer for PUSH_SUBSCRIPTIONS (migration 00019): the devices each
 * admin receives push notifications on. Admins only ever see and change
 * their own (every method but the store's is scoped by user id).
 */
export class PushSubscriptionsRegistry implements PushSubscriptionStore {
  private readonly dbh: ServerlessDatabase;

  private get db(): Kysely<MailDatabase> {
    return this.dbh.db;
  }

  public constructor(dbh: ServerlessDatabase) {
    this.dbh = dbh;
  }

  /** An admin's devices, most recently registered first. */
  public async listForUser(
    user_id: string,
  ): Promise<readonly PushSubscriptionSummary[]> {
    const rows = await this.db
      .selectFrom("push_subscriptions")
      .select(SUMMARY_COLUMNS)
      .where("user_id", "=", user_id)
      .orderBy("created_at", "desc")
      .execute();
    return rows.map(toSummary);
  }

  /**
   * Saves a browser's subscription for an admin. The endpoint identifies
   * the browser: saving it again refreshes its keys and label (and moves it
   * to this admin if another one had signed in to that browser before).
   */
  public async save(
    input: SavePushSubscriptionInput,
  ): Promise<PushSubscriptionSummary> {
    const now = Date.now();
    const row = await this.db
      .insertInto("push_subscriptions")
      .values({
        push_subscription_id: crypto.randomUUID(),
        user_id: input.user_id,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        device_label: input.device_label,
        expiration_time: input.expiration_time,
        created_at: now,
        updated_at: now,
        last_delivered_at: null,
        last_failed_at: null,
        last_failure_reason: null,
      })
      .onConflict((oc) =>
        oc.column("endpoint").doUpdateSet((eb) => ({
          user_id: input.user_id,
          p256dh: input.p256dh,
          auth: input.auth,
          device_label: eb.fn.coalesce(
            eb.val(input.device_label),
            eb.ref("push_subscriptions.device_label"),
          ),
          expiration_time: input.expiration_time,
          updated_at: now,
          last_failed_at: null,
          last_failure_reason: null,
        })),
      )
      .returning(SUMMARY_COLUMNS)
      .executeTakeFirstOrThrow();
    return toSummary(row);
  }

  /** Forgets one of an admin's devices; false if they have no such device. */
  public async removeForUser(
    user_id: string,
    push_subscription_id: string,
  ): Promise<boolean> {
    const result = await this.db
      .deleteFrom("push_subscriptions")
      .where("user_id", "=", user_id)
      .where("push_subscription_id", "=", push_subscription_id)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  /** {@link PushSubscriptionStore}: an admin's devices, with their keys. */
  public async listTargets(
    user_id: string,
    push_subscription_id?: string,
  ): Promise<readonly StoredPushTarget[]> {
    let query = this.db
      .selectFrom("push_subscriptions")
      .select(["push_subscription_id", "endpoint", "p256dh", "auth"])
      .where("user_id", "=", user_id);
    if (push_subscription_id !== undefined) {
      query = query.where("push_subscription_id", "=", push_subscription_id);
    }
    const rows = await query.execute();
    return rows.map((row) => ({
      push_subscription_id: row.push_subscription_id,
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    }));
  }

  public async recordDelivered(
    ids: readonly string[],
    at: number,
  ): Promise<void> {
    if (ids.length === 0) return;
    await this.db
      .updateTable("push_subscriptions")
      .set({
        last_delivered_at: at,
        last_failed_at: null,
        last_failure_reason: null,
      })
      .where("push_subscription_id", "in", ids)
      .execute();
  }

  public async recordFailed(
    failures: readonly { push_subscription_id: string; reason: string }[],
    at: number,
  ): Promise<void> {
    for (const { push_subscription_id, reason } of failures) {
      await this.db
        .updateTable("push_subscriptions")
        .set({ last_failed_at: at, last_failure_reason: reason })
        .where("push_subscription_id", "=", push_subscription_id)
        .execute();
    }
  }

  public async remove(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db
      .deleteFrom("push_subscriptions")
      .where("push_subscription_id", "in", ids)
      .execute();
  }
}

export default PushSubscriptionsRegistry;
