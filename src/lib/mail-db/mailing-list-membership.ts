// Who is "in" a mailing list.
//
// SUBSCRIBERS rows are never deleted: unsubscribing
// (POST /api/mailing-lists/unsubscribe) only adds an UNSUBSCRIBE_RECORDS row.
// A list's members are therefore its subscribers minus every address with an
// unsubscribe record for that list, compared case-insensitively, each address
// once. That is exactly the audience a send to the list's ID reaches
// (/api/send), so every reader of membership uses this one rule rather than
// the raw SUBSCRIBERS rows.

/** A subscriber row, as far as membership is concerned. */
export interface MembershipSubscriberRow {
  email: string;
  subscribe_time: number;
  /**
   * When the address confirmed its subscription (the consent record, Unix
   * ms); null when it joined before consent was recorded. Passed through to
   * the membership when the row carries it.
   */
  consent_confirmed_at?: number | null;
}

/** An unsubscribe record, as far as membership is concerned. */
export interface MembershipUnsubscribeRow {
  email: string;
  unsubscribe_time: number;
}

/** An address a send to the list reaches. */
export interface MailingListMember {
  email: string;
  /** When the address subscribed (Unix ms). */
  subscribe_time: number;
  /** When it confirmed (consent record); null = no consent record. */
  consent_confirmed_at?: number | null;
}

/** A subscriber that a send to the list skips, because it unsubscribed. */
export interface UnsubscribedMailingListSubscriber {
  email: string;
  /** When the address subscribed (Unix ms). */
  subscribe_time: number;
  /** The address's latest unsubscribe from the list (Unix ms). */
  unsubscribe_time: number;
  /** When it confirmed (consent record); null = no consent record. */
  consent_confirmed_at?: number | null;
}

export interface MailingListMembership {
  /** Active members, most recently subscribed first. */
  members: MailingListMember[];
  /** Subscribers who unsubscribed, most recently subscribed first. */
  unsubscribed: UnsubscribedMailingListSubscriber[];
}

/** Whether a subscriber is still in the list. */
export type MailingListSubscriberStatusKind = "active" | "unsubscribed";

/** One subscriber of a list, with whether it is still a member. */
export interface MailingListSubscriberStatus {
  email: string;
  /** "unsubscribed" addresses are skipped by sends to the list. */
  status: MailingListSubscriberStatusKind;
  /** When the address subscribed (Unix ms). */
  subscribe_time: number;
  /** The address's latest unsubscribe from the list (Unix ms); null while active. */
  unsubscribe_time: number | null;
  /** When it confirmed (consent record); null = no consent record. */
  consent_confirmed_at?: number | null;
}

/**
 * Every subscriber of one list with its status, most recently subscribed
 * first (an active member before an unsubscribed one on a tie).
 */
export function listSubscriberStatuses(
  membership: MailingListMembership,
): MailingListSubscriberStatus[] {
  return [
    ...membership.members.map(
      ({
        email,
        subscribe_time,
        ...consent
      }): MailingListSubscriberStatus => ({
        email,
        status: "active",
        subscribe_time,
        unsubscribe_time: null,
        ...consent,
      }),
    ),
    ...membership.unsubscribed.map(
      ({
        email,
        subscribe_time,
        unsubscribe_time,
        ...consent
      }): MailingListSubscriberStatus => ({
        email,
        status: "unsubscribed",
        subscribe_time,
        unsubscribe_time,
        ...consent,
      }),
    ),
  ].sort((a, b) => b.subscribe_time - a.subscribe_time);
}

/**
 * Splits ONE mailing list's subscriber rows into active members and
 * unsubscribed subscribers. Each address appears once (the most recent
 * subscription wins, keeping its original spelling); an address with any
 * unsubscribe record for the list is never a member. Unsubscribe records of
 * addresses that never subscribed are ignored.
 */
export function resolveMailingListMembership(
  subscribers: readonly MembershipSubscriberRow[],
  unsubscribeRecords: readonly MembershipUnsubscribeRow[],
): MailingListMembership {
  const latestUnsubscribe = new Map<string, number>();
  for (const record of unsubscribeRecords) {
    const key = record.email.toLowerCase();
    const previous = latestUnsubscribe.get(key);
    if (previous === undefined || record.unsubscribe_time > previous) {
      latestUnsubscribe.set(key, record.unsubscribe_time);
    }
  }

  // Newest first; Array.prototype.sort is stable, so ties keep input order.
  const newestFirst = [...subscribers].sort(
    (a, b) => b.subscribe_time - a.subscribe_time,
  );

  const seen = new Set<string>();
  const members: MailingListMember[] = [];
  const unsubscribed: UnsubscribedMailingListSubscriber[] = [];
  for (const row of newestFirst) {
    const { email, subscribe_time } = row;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    // Only rows that carry a consent record field pass one on, so callers
    // that never read consent see the same shape as before.
    const consent =
      row.consent_confirmed_at === undefined
        ? {}
        : { consent_confirmed_at: row.consent_confirmed_at };
    const unsubscribe_time = latestUnsubscribe.get(key);
    if (unsubscribe_time === undefined) {
      members.push({ email, subscribe_time, ...consent });
    } else {
      unsubscribed.push({ email, subscribe_time, unsubscribe_time, ...consent });
    }
  }

  return { members, unsubscribed };
}
