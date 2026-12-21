// Mailing-list sign-up summaries: an admin who turned them on gets at most
// one push notification per chosen period (hourly/daily/weekly), and only
// when someone joined one of their chosen lists since the last summary.
// The first sign-up after a quiet period is reported right away; sign-ups
// during the following period are collected into the next summary, sent by
// the next dispatch after the period ends (a join, or the scheduled
// dispatch endpoint). Pure logic plus an orchestrator over injected data
// sources, so it is unit tested without a database.

import type { VapidCredentials } from "@/lib/web-push/vapid";
import type { PushDeliveryReport } from "./deliver";
import type { PushNotificationPayload } from "./notification-payload";
import {
  DIGEST_SCHEDULE_TOLERANCE_MS,
  PUSH_NOTIFICATION_FREQUENCY_MS,
  type PushNotificationFrequency,
} from "./preferences";

/** Notification tag and RFC 8030 topic: each summary replaces the last. */
export const MAILING_LIST_JOINS_TAG = "mailing-list-joins";

/** How long a push service keeps an undelivered summary: one day. */
export const MAILING_LIST_JOINS_TTL_SECONDS = 24 * 60 * 60;

/** An admin with sign-up summaries on and at least one device. */
export interface MailingListJoinDigestCandidate {
  user_id: string;
  frequency: PushNotificationFrequency;
  /** null = every list. */
  mailing_list_ids: readonly string[] | null;
  /** Sign-ups after this moment are not reported yet. */
  window_start_at: number;
  last_notified_at: number | null;
}

/** Sign-ups to one list in a window. */
export interface MailingListJoinCount {
  mailing_list_id: string;
  name: string;
  joined: number;
}

/** Whether a summary may be sent now (the chosen period has passed). */
export function isMailingListJoinDigestDue(
  candidate: Pick<MailingListJoinDigestCandidate, "frequency" | "last_notified_at">,
  now: number,
): boolean {
  if (candidate.last_notified_at === null) return true;
  return (
    now - candidate.last_notified_at >=
    PUSH_NOTIFICATION_FREQUENCY_MS[candidate.frequency] -
      DIGEST_SCHEDULE_TOLERANCE_MS
  );
}

function people(count: number): string {
  return count === 1 ? "1 person" : `${count} people`;
}

/** At most this many lists are named in a summary's text. */
const NAMED_LISTS = 3;

/**
 * The notification summarizing sign-ups (at least one): how many people
 * joined, and where. Opens the list's subscribers page when one list is
 * involved, the list overview otherwise.
 */
export function buildMailingListJoinDigestNotification(
  counts: readonly MailingListJoinCount[],
  now: number,
): PushNotificationPayload {
  const lists = counts
    .filter((count) => count.joined > 0)
    .sort((a, b) => b.joined - a.joined || a.name.localeCompare(b.name));
  const total = lists.reduce((sum, count) => sum + count.joined, 0);
  if (total === 0) {
    throw new RangeError("A sign-up summary needs at least one sign-up.");
  }
  const title =
    total === 1
      ? "1 new mailing list subscriber"
      : `${total} new mailing list subscribers`;

  let body: string;
  let url: string;
  const [first] = lists;
  if (lists.length === 1 && first) {
    body = `${people(first.joined)} joined ${first.name}.`;
    url = `/admin/subscribers/${encodeURIComponent(first.mailing_list_id)}`;
  } else {
    const named = lists
      .slice(0, NAMED_LISTS)
      .map((count) => `${count.name} (+${count.joined})`);
    const others = lists.length - named.length;
    body =
      others > 0
        ? `${named.join(", ")} and ${others} more ${others === 1 ? "list" : "lists"}.`
        : `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}.`;
    url = "/admin/all_mailing_lists";
  }
  return {
    title,
    body,
    url,
    tag: MAILING_LIST_JOINS_TAG,
    renotify: true,
    timestamp: now,
  };
}

/** What the dispatcher reads and does, injected (database in production). */
export interface MailingListJoinDigestSources {
  /** null while push notifications are not configured. */
  getCredentials(): Promise<VapidCredentials | null>;
  /** Admins with summaries on and at least one device. */
  listCandidates(): Promise<readonly MailingListJoinDigestCandidate[]>;
  /** Sign-ups per list with `after < subscribe_time <= until`. */
  countJoins(
    after: number,
    until: number,
    mailing_list_ids: readonly string[] | null,
  ): Promise<readonly MailingListJoinCount[]>;
  /**
   * Starts the admin's next window at `now` (and records the summary as
   * sent) if nobody else did since `expected_window_start_at` was read;
   * false when another dispatch got there first.
   */
  claimWindow(
    user_id: string,
    expected_window_start_at: number,
    now: number,
  ): Promise<boolean>;
  deliver(
    user_id: string,
    notification: PushNotificationPayload,
    credentials: VapidCredentials,
  ): Promise<PushDeliveryReport>;
}

/** What one dispatch did. */
export interface MailingListJoinDigestRun {
  /** False when push notifications are not configured (nothing was done). */
  configured: boolean;
  /** Admins with summaries on and at least one device. */
  candidates: number;
  /** Admins whose period had passed and who had new sign-ups. */
  due: number;
  /** Admins a summary was sent to. */
  notified: number;
  devices_delivered: number;
  devices_failed: number;
  devices_removed: number;
}

/**
 * Sends every summary that is due. Safe to run concurrently and as often
 * as wanted: each admin's window is claimed atomically before sending, so
 * a summary goes out once, and never more often than the admin chose.
 */
export async function dispatchMailingListJoinDigests(
  sources: MailingListJoinDigestSources,
  now: number,
): Promise<MailingListJoinDigestRun> {
  const run: MailingListJoinDigestRun = {
    configured: false,
    candidates: 0,
    due: 0,
    notified: 0,
    devices_delivered: 0,
    devices_failed: 0,
    devices_removed: 0,
  };
  const credentials = await sources.getCredentials();
  if (credentials === null) return run;
  run.configured = true;

  const candidates = await sources.listCandidates();
  run.candidates = candidates.length;
  for (const candidate of candidates) {
    if (!isMailingListJoinDigestDue(candidate, now)) continue;
    if (
      candidate.mailing_list_ids !== null &&
      candidate.mailing_list_ids.length === 0
    ) {
      continue;
    }
    const counts = await sources.countJoins(
      candidate.window_start_at,
      now,
      candidate.mailing_list_ids,
    );
    if (!counts.some((count) => count.joined > 0)) continue;
    run.due += 1;
    if (
      !(await sources.claimWindow(
        candidate.user_id,
        candidate.window_start_at,
        now,
      ))
    ) {
      continue;
    }
    try {
      const report = await sources.deliver(
        candidate.user_id,
        buildMailingListJoinDigestNotification(counts, now),
        credentials,
      );
      run.notified += 1;
      run.devices_delivered += report.delivered;
      run.devices_failed += report.failed;
      run.devices_removed += report.removed;
    } catch (e: unknown) {
      console.error(
        `Failed to send the mailing-list sign-up summary to admin ${candidate.user_id}: `,
        e,
      );
    }
  }
  return run;
}
