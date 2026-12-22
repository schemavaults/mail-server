import type { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import type { Kysely, Transaction } from "@schemavaults/dbh";
import type { MailDatabase } from "./mail-database-type";
import {
  mailingListDefinition,
  type MailingListDefinition,
} from "@/lib/mailing-list-definition";
import {
  mailingListSubscriberTableRowSchema,
  type MailingListSubscriber,
} from "./mailing-list-subscriber-table";
import {
  mailingListUnsubscribeRecordTableRowSchema,
  type MailingListUnsubscribeRecord,
  type MailingListUnsubscribeTable,
} from "./mailing-list-unsubscribe-record-table";
import {
  pendingSubscriptionRowSchema,
  type PendingSubscription,
} from "./pending-subscriptions-table";
import {
  listSubscriberStatuses,
  resolveMailingListMembership,
  type MailingListMembership,
  type MembershipUnsubscribeRow,
} from "./mailing-list-membership";
import type {
  CreatePendingSubscriptionInput,
  CreatePendingSubscriptionResult,
  IMailingListRegistry,
  OutstandingConfirmationRequestRow,
  SubscriberMembership,
} from "./IMailingListRegistry";
import type { SubscriberConsentRecord } from "@/lib/mailing-list-compliance/consent";

/** A BIGINT millisecond column, which the driver may return as a string. */
function toMillis(value: number | string): number {
  return typeof value === "number" ? value : Number.parseInt(value);
}

/** A nullable BIGINT millisecond column (absent before its migration ran). */
function toNullableMillis(
  value: number | string | null | undefined,
): number | null | undefined {
  if (value === undefined || value === null) return value;
  return toMillis(value);
}

/** Groups rows by mailing list ID. */
function groupByMailingList<T extends { mailing_list_id: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.mailing_list_id);
    if (group) group.push(row);
    else groups.set(row.mailing_list_id, [row]);
  }
  return groups;
}

export class MailingListRegistry implements IMailingListRegistry {
  private readonly dbh: ServerlessDatabase;
  private readonly debug: boolean;

  private get db(): Kysely<MailDatabase> {
    return this.dbh.db;
  }

  public constructor(dbh: ServerlessDatabase, debug: boolean = false) {
    this.dbh = dbh;
    this.debug = debug;
  }

  private isValidMailingListDefinition(
    maybe_mailing_list_obj: unknown,
  ): maybe_mailing_list_obj is MailingListDefinition {
    const parsed = mailingListDefinition.safeParse(maybe_mailing_list_obj);
    if (!parsed.success) {
      return false;
    } else {
      return true;
    }
  }

  private parseMailingListDefiniton(
    value: MailingListDefinition,
  ): MailingListDefinition {
    return {
      ...value,
      created_at:
        typeof value.created_at === "number"
          ? value.created_at
          : Number.parseInt(value.created_at),
    };
  }

  public async listMailingLists(
    query_type: "public" | "all",
  ): Promise<readonly MailingListDefinition[]> {
    let listQuery = this.db.selectFrom("mailing_lists").selectAll();
    if (query_type === "public") {
      listQuery = listQuery.where("public", "=", true);
    }
    const result = await listQuery.execute();
    const parsed = result.map(this.parseMailingListDefiniton);
    if (!parsed.every(this.isValidMailingListDefinition)) {
      throw new Error(
        "Failed to parse mailing list definitions from database!",
      );
    }
    if (query_type === "public") {
      return parsed.filter(
        (ml) => ml.public,
      ) satisfies readonly MailingListDefinition[];
    }
    return parsed satisfies readonly MailingListDefinition[];
  }

  public async createMailingList(
    mailing_list: MailingListDefinition,
  ): Promise<void> {
    if (!this.isValidMailingListDefinition(mailing_list)) {
      throw new Error(
        "Invalid mailing list definition to insert as a row into database!",
      );
    }
    await this.db.insertInto("mailing_lists").values(mailing_list).execute();
  }

  private isValidMailingListSubscriberDefinition(
    maybe_mailing_list_subscriber_ref_obj: unknown,
  ): maybe_mailing_list_subscriber_ref_obj is MailingListSubscriber {
    const parsed = mailingListSubscriberTableRowSchema.safeParse(
      maybe_mailing_list_subscriber_ref_obj,
    );
    if (!parsed.success) {
      console.error(
        "Received bad mailing list subscriber row!",
        { row: maybe_mailing_list_subscriber_ref_obj, issues: parsed.error.issues },
      );
      return false;
    }
    return true;
  }

  private parseMailingListSubscriberDefinition(
    mailing_list_subscriber_row: MailingListSubscriber,
  ): MailingListSubscriber {
    const row = mailing_list_subscriber_row as MailingListSubscriber & {
      consent_requested_at?: number | string | null;
      consent_confirmed_at?: number | string | null;
    };
    const parsed: MailingListSubscriber = {
      ...mailing_list_subscriber_row,
      subscribe_time:
        typeof mailing_list_subscriber_row["subscribe_time"] === "number"
          ? mailing_list_subscriber_row["subscribe_time"]
          : Number.parseInt(mailing_list_subscriber_row["subscribe_time"]),
    };
    // The consent record's BIGINT columns (migration 00017).
    if (row.consent_requested_at !== undefined) {
      parsed.consent_requested_at = toNullableMillis(row.consent_requested_at);
    }
    if (row.consent_confirmed_at !== undefined) {
      parsed.consent_confirmed_at = toNullableMillis(row.consent_confirmed_at);
    }
    return parsed;
  }

  private isValidMailingListUnsubscribeRecordDefinition(
    maybe_mailing_list_unsubscribe_ref_obj: unknown,
  ): maybe_mailing_list_unsubscribe_ref_obj is MailingListSubscriber {
    const parsed = mailingListUnsubscribeRecordTableRowSchema.safeParse(
      maybe_mailing_list_unsubscribe_ref_obj,
    );
    if (!parsed.success) {
      return false;
    } else {
      return true;
    }
  }

  public async joinMailingList(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
    email: string,
  ): Promise<void> {
    const newSubscriberDefinition: MailingListSubscriber = {
      mailing_list_id,
      email,
      subscribe_time: Date.now(),
      // Added without a confirmed request: no consent record.
      consent_requested_at: null,
      consent_confirmed_at: null,
      consent_method: null,
      consent_request_source: null,
      consent_list_name: null,
      consent_list_description: null,
      consent_sender_identification: null,
    };

    if (!this.isValidMailingListSubscriberDefinition(newSubscriberDefinition)) {
      throw new Error(
        "Failed to create row to insert into mailing list subscribers table!",
      );
    }

    await this.db
      .insertInto("subscribers")
      .values(newSubscriberDefinition)
      .execute();
  }

  public async leaveMailingList(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
    email: string,
  ): Promise<void> {
    const newUnsubscribeRecord: MailingListUnsubscribeRecord = {
      mailing_list_id,
      email,
      unsubscribe_time: Date.now(),
    };

    if (
      !this.isValidMailingListUnsubscribeRecordDefinition(newUnsubscribeRecord)
    ) {
      throw new Error(
        "Failed to create new row to insert new unsubscribe record into mailing lists database!",
      );
    }

    await this.db
      .insertInto("unsubscribe_records")
      .values(newUnsubscribeRecord)
      .execute();
  }

  public async listSubscribers(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
  ): Promise<readonly MailingListSubscriber[]> {
    const result = await this.db
      .selectFrom("subscribers")
      .selectAll()
      .where("mailing_list_id", "=", mailing_list_id)
      .orderBy("subscribe_time", "desc")
      .execute();

    return this.parseSubscriberRows(result);
  }

  private parseSubscriberRows(
    rows: readonly MailingListSubscriber[],
  ): MailingListSubscriber[] {
    const parsed = rows.map(this.parseMailingListSubscriberDefinition);

    if (!parsed.every(this.isValidMailingListSubscriberDefinition)) {
      throw new Error("Failed to parse subscriber definitions from database!");
    }

    return parsed satisfies MailingListSubscriber[];
  }

  public async getMailingListMembership(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
  ): Promise<MailingListMembership> {
    const [subscribers, unsubscribeRows] = await Promise.all([
      this.listSubscribers(mailing_list_id),
      this.db
        .selectFrom("unsubscribe_records")
        .select(["email", "unsubscribe_time"])
        .where("mailing_list_id", "=", mailing_list_id)
        .execute(),
    ]);

    return resolveMailingListMembership(
      subscribers,
      unsubscribeRows.map(
        (row): MembershipUnsubscribeRow => ({
          email: row.email,
          unsubscribe_time: toMillis(row.unsubscribe_time),
        }),
      ),
    );
  }

  public async listMailingListMemberships(): Promise<
    ReadonlyMap<MailingListDefinition["mailing_list_id"], MailingListMembership>
  > {
    const [subscriberRows, unsubscribeRows] = await Promise.all([
      this.db.selectFrom("subscribers").selectAll().execute(),
      this.db
        .selectFrom("unsubscribe_records")
        .select(["mailing_list_id", "email", "unsubscribe_time"])
        .execute(),
    ]);

    const unsubscribesByList = groupByMailingList(
      unsubscribeRows.map((row) => ({
        mailing_list_id: row.mailing_list_id,
        email: row.email,
        unsubscribe_time: toMillis(row.unsubscribe_time),
      })),
    );

    const memberships = new Map<string, MailingListMembership>();
    for (const [mailing_list_id, subscribers] of groupByMailingList(
      this.parseSubscriberRows(subscriberRows),
    )) {
      memberships.set(
        mailing_list_id,
        resolveMailingListMembership(
          subscribers,
          unsubscribesByList.get(mailing_list_id) ?? [],
        ),
      );
    }
    return memberships;
  }

  public async listSubscriberMemberships(
    email: string,
  ): Promise<readonly SubscriberMembership[]> {
    const address = email.toLowerCase();
    const [subscriberRows, unsubscribeRows] = await Promise.all([
      this.db
        .selectFrom("subscribers")
        .selectAll()
        .where((eb) => eb(eb.fn("lower", ["email"]), "=", address))
        .orderBy("subscribe_time", "asc")
        .execute(),
      this.db
        .selectFrom("unsubscribe_records")
        .select(["mailing_list_id", "email", "unsubscribe_time"])
        .where((eb) => eb(eb.fn("lower", ["email"]), "=", address))
        .execute(),
    ]);

    const unsubscribesByList = groupByMailingList(
      unsubscribeRows.map((row) => ({
        mailing_list_id: row.mailing_list_id,
        email: row.email,
        unsubscribe_time: toMillis(row.unsubscribe_time),
      })),
    );

    // Membership of one address in a list depends only on that address's own
    // rows, so the shared rule applied to them decides its status.
    const memberships: SubscriberMembership[] = [];
    for (const [mailing_list_id, subscribers] of groupByMailingList(
      this.parseSubscriberRows(subscriberRows),
    )) {
      const statuses = listSubscriberStatuses(
        resolveMailingListMembership(
          subscribers,
          unsubscribesByList.get(mailing_list_id) ?? [],
        ),
      );
      for (const status of statuses) {
        memberships.push({ mailing_list_id, ...status });
      }
    }
    return memberships.sort((a, b) => a.subscribe_time - b.subscribe_time);
  }

  public async isAlreadySubscribed(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
    email: string,
  ): Promise<boolean> {
    const result = await this.db
      .selectFrom("subscribers")
      .select("email")
      .where("mailing_list_id", "=", mailing_list_id)
      .where("email", "=", email)
      .executeTakeFirst();
    return Boolean(result);
  }

  public async createPendingSubscription(
    input: CreatePendingSubscriptionInput,
  ): Promise<CreatePendingSubscriptionResult> {
    const now = Date.now();
    const expires_at = now + input.ttl_ms;
    const pending_subscription_id = crypto.randomUUID();

    await this.db
      .insertInto("pending_subscriptions")
      .values({
        pending_subscription_id,
        mailing_list_id: input.mailing_list_id,
        email: input.email,
        token_hash: input.token_hash,
        created_at: now,
        expires_at,
        confirmed_at: null,
        consent_request_source: input.snapshot?.consent_request_source ?? null,
        consent_list_name: input.snapshot?.consent_list_name ?? null,
        consent_list_description:
          input.snapshot?.consent_list_description ?? null,
        consent_sender_identification:
          input.snapshot?.consent_sender_identification ?? null,
      })
      .execute();

    return { pending_subscription_id, expires_at };
  }

  public async findPendingSubscriptionByTokenHash(
    token_hash: string,
  ): Promise<PendingSubscription | null> {
    const result = await this.db
      .selectFrom("pending_subscriptions")
      .selectAll()
      .where("token_hash", "=", token_hash)
      .executeTakeFirst();
    if (!result) {
      return null;
    }
    const normalized = {
      ...result,
      // Requests made before migration 00017 have no snapshot.
      consent_request_source: result.consent_request_source ?? null,
      consent_list_name: result.consent_list_name ?? null,
      consent_list_description: result.consent_list_description ?? null,
      consent_sender_identification:
        result.consent_sender_identification ?? null,
      created_at:
        typeof result.created_at === "number"
          ? result.created_at
          : Number.parseInt(result.created_at as unknown as string),
      expires_at:
        typeof result.expires_at === "number"
          ? result.expires_at
          : Number.parseInt(result.expires_at as unknown as string),
      confirmed_at:
        result.confirmed_at === null || result.confirmed_at === undefined
          ? null
          : typeof result.confirmed_at === "number"
            ? result.confirmed_at
            : Number.parseInt(result.confirmed_at as unknown as string),
    };
    const parsed = pendingSubscriptionRowSchema.safeParse(normalized);
    if (!parsed.success) {
      throw new Error("Failed to parse pending subscription row from database!");
    }
    return parsed.data;
  }

  public async markPendingSubscriptionConfirmed(
    pending_subscription_id: string,
    now: number,
  ): Promise<void> {
    await this.db
      .updateTable("pending_subscriptions")
      .set({ confirmed_at: now })
      .where("pending_subscription_id", "=", pending_subscription_id)
      .execute();
  }

  /**
   * Ends an unconfirmed request now (its link stops working), e.g. when its
   * email could not be sent, so a later re-confirmation run asks again.
   */
  public async expirePendingSubscription(
    pending_subscription_id: string,
    now: number,
  ): Promise<void> {
    await this.db
      .updateTable("pending_subscriptions")
      .set({ expires_at: now })
      .where("pending_subscription_id", "=", pending_subscription_id)
      .where("confirmed_at", "is", null)
      .execute();
  }

  /**
   * Writes the consent record onto the address's SUBSCRIBERS row for the
   * list (matched case-insensitively), replacing any earlier record: the
   * newest confirmation wins. Returns whether a row was updated.
   */
  public async recordSubscriberConsent(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
    email: string,
    record: SubscriberConsentRecord,
  ): Promise<boolean> {
    const result = await this.db
      .updateTable("subscribers")
      .set(record)
      .where("mailing_list_id", "=", mailing_list_id)
      .where((eb) => eb(eb.fn("lower", ["email"]), "=", email.toLowerCase()))
      .executeTakeFirst();
    return Number(result.numUpdatedRows) > 0;
  }

  public async listOutstandingConfirmationRequests(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
    now: number,
  ): Promise<readonly OutstandingConfirmationRequestRow[]> {
    const rows = await this.db
      .selectFrom("pending_subscriptions")
      .select(["email", "expires_at", "confirmed_at"])
      .where("mailing_list_id", "=", mailing_list_id)
      .where("confirmed_at", "is", null)
      .where("expires_at", ">", now)
      .execute();
    return rows.map((row) => ({
      email: row.email,
      expires_at: toMillis(row.expires_at as number | string),
      confirmed_at: null,
    }));
  }

  /** The list, or null when no list has the ID. */
  public async findMailingList(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
  ): Promise<MailingListDefinition | null> {
    const result = await this.db
      .selectFrom("mailing_lists")
      .selectAll()
      .where("mailing_list_id", "=", mailing_list_id)
      .executeTakeFirst();
    if (result === undefined) return null;
    const parsed = await mailingListDefinition.safeParseAsync(
      this.parseMailingListDefiniton(result) satisfies MailingListDefinition,
    );
    if (!parsed.success) {
      throw parsed.error;
    }
    return parsed.data;
  }

  public async getMailingList(
    mailing_list_id: MailingListDefinition["mailing_list_id"],
  ): Promise<MailingListDefinition> {
    const result = await this.db
      .selectFrom("mailing_lists")
      .selectAll()
      .where("mailing_list_id", "=", mailing_list_id)
      .executeTakeFirstOrThrow();
    const parsed = await mailingListDefinition.safeParseAsync(
      this.parseMailingListDefiniton(result) satisfies MailingListDefinition,
    );
    if (!parsed.success) {
      throw parsed.error;
    }
    return parsed.data;
  }

  /**
   * How many addresses joined each list with `after < subscribe_time <=
   * until` (a confirmed double opt-in adds the SUBSCRIBERS row), for the
   * lists in `mailing_list_ids` (every list when null). Lists nobody joined
   * are left out. Used by the admins' sign-up summary notifications.
   */
  public async countJoinsByMailingList(
    after: number,
    until: number,
    mailing_list_ids: readonly string[] | null,
  ): Promise<
    readonly { mailing_list_id: string; name: string; joined: number }[]
  > {
    if (mailing_list_ids !== null && mailing_list_ids.length === 0) return [];
    let query = this.db
      .selectFrom("subscribers as s")
      .innerJoin("mailing_lists as l", "l.mailing_list_id", "s.mailing_list_id")
      .select((eb) => [
        "s.mailing_list_id",
        "l.name",
        eb.fn.countAll<number | string>().as("joined"),
      ])
      .where("s.subscribe_time", ">", after)
      .where("s.subscribe_time", "<=", until)
      .groupBy(["s.mailing_list_id", "l.name"]);
    if (mailing_list_ids !== null) {
      query = query.where("s.mailing_list_id", "in", [...mailing_list_ids]);
    }
    const rows = await query.execute();
    return rows.map((row) => ({
      mailing_list_id: row.mailing_list_id,
      name: row.name,
      joined: Number(row.joined),
    }));
  }
}
