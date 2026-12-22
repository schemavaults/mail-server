import "server-only";

import { after } from "next/server";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import {
  MailingListRegistry,
  PushNotificationPreferencesRegistry,
  PushSubscriptionsRegistry,
  WebPushSettingsRegistry,
} from "@/lib/mail-db";
import { deliverToUser } from "./deliver";
import {
  dispatchMailingListJoinDigests,
  MAILING_LIST_JOINS_TAG,
  MAILING_LIST_JOINS_TTL_SECONDS,
  type MailingListJoinDigestRun,
  type MailingListJoinDigestSources,
} from "./mailing-list-join-digest";

/** The digest dispatcher's data sources, backed by the database. */
export function createDatabaseMailingListJoinDigestSources(
  dbh: ServerlessDatabase,
): MailingListJoinDigestSources {
  const preferences = new PushNotificationPreferencesRegistry(dbh);
  const subscriptions = new PushSubscriptionsRegistry(dbh);
  return {
    getCredentials: () => new WebPushSettingsRegistry(dbh).getSendingCredentials(),
    listCandidates: () => preferences.listMailingListJoinCandidates(),
    countJoins: (after, until, ids) =>
      new MailingListRegistry(dbh).countJoinsByMailingList(after, until, ids),
    claimWindow: (user_id, expected, now) =>
      preferences.claimMailingListJoinsWindow(user_id, expected, now),
    deliver: (user_id, notification, credentials) =>
      deliverToUser({
        store: subscriptions,
        credentials,
        user_id,
        notification,
        push: {
          ttlSeconds: MAILING_LIST_JOINS_TTL_SECONDS,
          urgency: "normal",
          // A device that was offline gets only the latest summary.
          topic: MAILING_LIST_JOINS_TAG,
        },
      }),
  };
}

/** Sends every mailing-list sign-up summary that is due. */
export async function runMailingListJoinDigests(
  now: number = Date.now(),
): Promise<MailingListJoinDigestRun> {
  await using dbh = ServerlessDatabase.getAsyncResource();
  return await dispatchMailingListJoinDigests(
    createDatabaseMailingListJoinDigestSources(dbh),
    now,
  );
}

/**
 * After the current response is sent, sends the sign-up summaries that are
 * due (called when someone joins a list, so the first sign-up after a quiet
 * period is reported at once). Never throws, and never delays the response.
 */
export function scheduleMailingListJoinDigests(): void {
  const task = async () => {
    try {
      await runMailingListJoinDigests();
    } catch (e: unknown) {
      console.error("Failed to send mailing-list sign-up summaries: ", e);
    }
  };
  try {
    after(task);
  } catch {
    // Outside a request (scripts, tests): run it detached.
    void task();
  }
}
