import { describe, expect, it } from "bun:test";
import type { VapidCredentials } from "@/lib/web-push/vapid";
import type { PushNotificationPayload } from "../notification-payload";
import {
  buildMailingListJoinDigestNotification,
  dispatchMailingListJoinDigests,
  isMailingListJoinDigestDue,
  type MailingListJoinCount,
  type MailingListJoinDigestCandidate,
  type MailingListJoinDigestSources,
} from "../mailing-list-join-digest";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);
const CREDENTIALS: VapidCredentials = {
  publicKey: "public",
  privateKey: "private",
  subject: "mailto:ops@example.com",
};
const NEWSLETTER = "11111111-1111-4111-8111-111111111111";
const BETA = "22222222-2222-4222-8222-222222222222";

describe("isMailingListJoinDigestDue", () => {
  it("is due when no summary was sent yet", () => {
    expect(
      isMailingListJoinDigestDue({ frequency: "weekly", last_notified_at: null }, NOW),
    ).toBe(true);
  });

  it("waits for the chosen period, with a few minutes' slack for schedulers", () => {
    const due = (frequency: "hourly" | "daily" | "weekly", ago: number) =>
      isMailingListJoinDigestDue({ frequency, last_notified_at: NOW - ago }, NOW);
    expect(due("hourly", 30 * 60 * 1000)).toBe(false);
    expect(due("hourly", 58 * 60 * 1000)).toBe(true);
    expect(due("daily", 23 * HOUR)).toBe(false);
    expect(due("daily", DAY)).toBe(true);
    expect(due("weekly", 6 * DAY)).toBe(false);
    expect(due("weekly", 7 * DAY)).toBe(true);
  });
});

describe("buildMailingListJoinDigestNotification", () => {
  it("names the one list and opens its subscribers", () => {
    expect(
      buildMailingListJoinDigestNotification(
        [{ mailing_list_id: NEWSLETTER, name: "Newsletter", joined: 1 }],
        NOW,
      ),
    ).toEqual({
      title: "1 new mailing list subscriber",
      body: "1 person joined Newsletter.",
      url: `/admin/subscribers/${NEWSLETTER}`,
      tag: "mailing-list-joins",
      renotify: true,
      timestamp: NOW,
    });
  });

  it("totals several lists, busiest first, and opens the list overview", () => {
    const notification = buildMailingListJoinDigestNotification(
      [
        { mailing_list_id: BETA, name: "Beta", joined: 2 },
        { mailing_list_id: NEWSLETTER, name: "Newsletter", joined: 5 },
      ],
      NOW,
    );
    expect(notification.title).toBe("7 new mailing list subscribers");
    expect(notification.body).toBe("Newsletter (+5) and Beta (+2).");
    expect(notification.url).toBe("/admin/all_mailing_lists");
  });

  it("names at most three lists", () => {
    const counts: MailingListJoinCount[] = ["A", "B", "C", "D", "E"].map(
      (name, i) => ({ mailing_list_id: `id-${name}`, name, joined: 5 - i }),
    );
    expect(buildMailingListJoinDigestNotification(counts, NOW).body).toBe(
      "A (+5), B (+4), C (+3) and 2 more lists.",
    );
  });

  it("refuses to summarize nothing", () => {
    expect(() => buildMailingListJoinDigestNotification([], NOW)).toThrow(
      RangeError,
    );
  });
});

/** In-memory data sources recording what the dispatcher did. */
function fakeSources(options: {
  credentials?: VapidCredentials | null;
  candidates: MailingListJoinDigestCandidate[];
  joins: { mailing_list_id: string; name: string; at: number }[];
  /** Users whose window another dispatch already claimed. */
  lostRaces?: string[];
}) {
  const delivered: { user_id: string; notification: PushNotificationPayload }[] = [];
  const claims: { user_id: string; expected: number; now: number }[] = [];
  const countCalls: { after: number; until: number; ids: readonly string[] | null }[] = [];
  const sources: MailingListJoinDigestSources = {
    getCredentials: async () =>
      options.credentials === undefined ? CREDENTIALS : options.credentials,
    listCandidates: async () => options.candidates,
    countJoins: async (after, until, ids) => {
      countCalls.push({ after, until, ids });
      const counts = new Map<string, MailingListJoinCount>();
      for (const join of options.joins) {
        if (join.at <= after || join.at > until) continue;
        if (ids !== null && !ids.includes(join.mailing_list_id)) continue;
        const count = counts.get(join.mailing_list_id) ?? {
          mailing_list_id: join.mailing_list_id,
          name: join.name,
          joined: 0,
        };
        count.joined += 1;
        counts.set(join.mailing_list_id, count);
      }
      return [...counts.values()];
    },
    claimWindow: async (user_id, expected, now) => {
      claims.push({ user_id, expected, now });
      return !(options.lostRaces ?? []).includes(user_id);
    },
    deliver: async (user_id, notification) => {
      delivered.push({ user_id, notification });
      return { devices: 2, delivered: 1, failed: 1, removed: 0 };
    },
  };
  return { sources, delivered, claims, countCalls };
}

function candidate(
  user_id: string,
  overrides: Partial<MailingListJoinDigestCandidate> = {},
): MailingListJoinDigestCandidate {
  return {
    user_id,
    frequency: "daily",
    mailing_list_ids: null,
    window_start_at: NOW - 2 * DAY,
    last_notified_at: NOW - 2 * DAY,
    ...overrides,
  };
}

describe("dispatchMailingListJoinDigests", () => {
  it("does nothing while push notifications are not configured", async () => {
    const { sources, delivered } = fakeSources({
      credentials: null,
      candidates: [candidate("admin-1")],
      joins: [{ mailing_list_id: NEWSLETTER, name: "Newsletter", at: NOW - HOUR }],
    });
    expect(await dispatchMailingListJoinDigests(sources, NOW)).toMatchObject({
      configured: false,
      notified: 0,
    });
    expect(delivered).toEqual([]);
  });

  it("sends a due admin one summary of the sign-ups since their window started", async () => {
    const { sources, delivered, claims, countCalls } = fakeSources({
      candidates: [candidate("admin-1", { window_start_at: NOW - 3 * HOUR })],
      joins: [
        { mailing_list_id: NEWSLETTER, name: "Newsletter", at: NOW - 4 * HOUR },
        { mailing_list_id: NEWSLETTER, name: "Newsletter", at: NOW - 2 * HOUR },
        { mailing_list_id: BETA, name: "Beta", at: NOW - HOUR },
        { mailing_list_id: BETA, name: "Beta", at: NOW },
      ],
    });
    const run = await dispatchMailingListJoinDigests(sources, NOW);
    expect(run).toEqual({
      configured: true,
      candidates: 1,
      due: 1,
      notified: 1,
      devices_delivered: 1,
      devices_failed: 1,
      devices_removed: 0,
    });
    expect(countCalls).toEqual([{ after: NOW - 3 * HOUR, until: NOW, ids: null }]);
    expect(claims).toEqual([
      { user_id: "admin-1", expected: NOW - 3 * HOUR, now: NOW },
    ]);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]!.notification.title).toBe("3 new mailing list subscribers");
    expect(delivered[0]!.notification.body).toBe("Beta (+2) and Newsletter (+1).");
  });

  it("never notifies more often than the admin chose", async () => {
    const { sources, delivered, countCalls } = fakeSources({
      candidates: [candidate("admin-1", { frequency: "daily", last_notified_at: NOW - HOUR })],
      joins: [{ mailing_list_id: NEWSLETTER, name: "Newsletter", at: NOW - 10 * 60 * 1000 }],
    });
    const run = await dispatchMailingListJoinDigests(sources, NOW);
    expect(run.due).toBe(0);
    expect(countCalls).toEqual([]);
    expect(delivered).toEqual([]);
  });

  it("stays quiet (and keeps the window open) when nobody joined", async () => {
    const { sources, delivered, claims } = fakeSources({
      candidates: [candidate("admin-1")],
      joins: [],
    });
    expect((await dispatchMailingListJoinDigests(sources, NOW)).due).toBe(0);
    expect(claims).toEqual([]);
    expect(delivered).toEqual([]);
  });

  it("only counts the admin's chosen lists", async () => {
    const { sources, delivered } = fakeSources({
      candidates: [
        candidate("only-beta", { mailing_list_ids: [BETA] }),
        candidate("no-lists", { mailing_list_ids: [] }),
      ],
      joins: [{ mailing_list_id: NEWSLETTER, name: "Newsletter", at: NOW - HOUR }],
    });
    const run = await dispatchMailingListJoinDigests(sources, NOW);
    expect(run).toMatchObject({ candidates: 2, due: 0, notified: 0 });
    expect(delivered).toEqual([]);
  });

  it("does not send when another dispatch claimed the window first", async () => {
    const { sources, delivered } = fakeSources({
      candidates: [candidate("admin-1"), candidate("admin-2")],
      joins: [{ mailing_list_id: NEWSLETTER, name: "Newsletter", at: NOW - HOUR }],
      lostRaces: ["admin-1"],
    });
    const run = await dispatchMailingListJoinDigests(sources, NOW);
    expect(run).toMatchObject({ due: 2, notified: 1 });
    expect(delivered.map((d) => d.user_id)).toEqual(["admin-2"]);
  });

  it("keeps going when one admin's delivery throws", async () => {
    const { sources } = fakeSources({
      candidates: [candidate("admin-1"), candidate("admin-2")],
      joins: [{ mailing_list_id: NEWSLETTER, name: "Newsletter", at: NOW - HOUR }],
    });
    const deliver = sources.deliver;
    sources.deliver = async (user_id, notification, credentials) => {
      if (user_id === "admin-1") throw new Error("database down");
      return deliver(user_id, notification, credentials);
    };
    const run = await dispatchMailingListJoinDigests(sources, NOW);
    expect(run).toMatchObject({ due: 2, notified: 1 });
  });
});
