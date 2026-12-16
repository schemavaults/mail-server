import { describe, expect, test } from "bun:test";
import {
  listSubscriberStatuses,
  resolveMailingListMembership,
} from "../mailing-list-membership";

describe("resolveMailingListMembership", () => {
  test("every subscriber is a member while nobody unsubscribed, newest first", () => {
    expect(
      resolveMailingListMembership(
        [
          { email: "old@example.com", subscribe_time: 1 },
          { email: "new@example.com", subscribe_time: 3 },
          { email: "mid@example.com", subscribe_time: 2 },
        ],
        [],
      ),
    ).toEqual({
      members: [
        { email: "new@example.com", subscribe_time: 3 },
        { email: "mid@example.com", subscribe_time: 2 },
        { email: "old@example.com", subscribe_time: 1 },
      ],
      unsubscribed: [],
    });
  });

  test("an unsubscribe record removes the address, case-insensitively", () => {
    const { members, unsubscribed } = resolveMailingListMembership(
      [
        { email: "Alice@Example.com", subscribe_time: 10 },
        { email: "bob@example.com", subscribe_time: 20 },
      ],
      [{ email: "alice@example.COM", unsubscribe_time: 30 }],
    );
    expect(members).toEqual([{ email: "bob@example.com", subscribe_time: 20 }]);
    expect(unsubscribed).toEqual([
      { email: "Alice@Example.com", subscribe_time: 10, unsubscribe_time: 30 },
    ]);
  });

  test("reports the latest of several unsubscribe records", () => {
    const { unsubscribed } = resolveMailingListMembership(
      [{ email: "a@example.com", subscribe_time: 1 }],
      [
        { email: "a@example.com", unsubscribe_time: 5 },
        { email: "A@example.com", unsubscribe_time: 9 },
        { email: "a@example.com", unsubscribe_time: 7 },
      ],
    );
    expect(unsubscribed).toEqual([
      { email: "a@example.com", subscribe_time: 1, unsubscribe_time: 9 },
    ]);
  });

  test("an unsubscribe predating the subscription still removes it, as sends do", () => {
    const { members, unsubscribed } = resolveMailingListMembership(
      [{ email: "a@example.com", subscribe_time: 100 }],
      [{ email: "a@example.com", unsubscribe_time: 50 }],
    );
    expect(members).toEqual([]);
    expect(unsubscribed).toHaveLength(1);
  });

  test("lists each address once, keeping its most recent subscription", () => {
    const { members } = resolveMailingListMembership(
      [
        { email: "dup@example.com", subscribe_time: 1 },
        { email: "DUP@example.com", subscribe_time: 2 },
      ],
      [],
    );
    expect(members).toEqual([{ email: "DUP@example.com", subscribe_time: 2 }]);
  });

  test("ignores unsubscribe records of addresses that never subscribed", () => {
    expect(
      resolveMailingListMembership(
        [{ email: "a@example.com", subscribe_time: 1 }],
        [{ email: "stranger@example.com", unsubscribe_time: 2 }],
      ),
    ).toEqual({
      members: [{ email: "a@example.com", subscribe_time: 1 }],
      unsubscribed: [],
    });
  });

  test("does not reorder its input", () => {
    const subscribers = [
      { email: "a@example.com", subscribe_time: 1 },
      { email: "b@example.com", subscribe_time: 2 },
    ];
    resolveMailingListMembership(subscribers, []);
    expect(subscribers.map((s) => s.email)).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });
});

describe("listSubscriberStatuses", () => {
  test("marks each subscriber active or unsubscribed, newest subscription first", () => {
    expect(
      listSubscriberStatuses(
        resolveMailingListMembership(
          [
            { email: "a@example.com", subscribe_time: 1 },
            { email: "b@example.com", subscribe_time: 2 },
            { email: "c@example.com", subscribe_time: 3 },
          ],
          [{ email: "B@example.com", unsubscribe_time: 5 }],
        ),
      ),
    ).toEqual([
      {
        email: "c@example.com",
        status: "active",
        subscribe_time: 3,
        unsubscribe_time: null,
      },
      {
        email: "b@example.com",
        status: "unsubscribed",
        subscribe_time: 2,
        unsubscribe_time: 5,
      },
      {
        email: "a@example.com",
        status: "active",
        subscribe_time: 1,
        unsubscribe_time: null,
      },
    ]);
  });

  test("puts an active member before an unsubscribed one subscribed at the same time", () => {
    expect(
      listSubscriberStatuses({
        members: [{ email: "in@example.com", subscribe_time: 7 }],
        unsubscribed: [
          { email: "out@example.com", subscribe_time: 7, unsubscribe_time: 8 },
        ],
      }).map((subscriber) => subscriber.status),
    ).toEqual(["active", "unsubscribed"]);
  });

  test("lists nobody for a list nobody subscribed to", () => {
    expect(listSubscriberStatuses({ members: [], unsubscribed: [] })).toEqual(
      [],
    );
  });
});

describe("consent records in membership", () => {
  test("pass each subscriber's confirmation time through to members and statuses", () => {
    const membership = resolveMailingListMembership(
      [
        { email: "confirmed@example.com", subscribe_time: 2, consent_confirmed_at: 3 },
        { email: "legacy@example.com", subscribe_time: 1, consent_confirmed_at: null },
        { email: "left@example.com", subscribe_time: 0, consent_confirmed_at: 1 },
      ],
      [{ email: "LEFT@example.com", unsubscribe_time: 5 }],
    );
    expect(membership.members).toEqual([
      { email: "confirmed@example.com", subscribe_time: 2, consent_confirmed_at: 3 },
      { email: "legacy@example.com", subscribe_time: 1, consent_confirmed_at: null },
    ]);
    expect(listSubscriberStatuses(membership)).toContainEqual({
      email: "left@example.com",
      status: "unsubscribed",
      subscribe_time: 0,
      unsubscribe_time: 5,
      consent_confirmed_at: 1,
    });
  });

  test("leave rows without consent fields unchanged", () => {
    expect(
      resolveMailingListMembership([{ email: "a@example.com", subscribe_time: 1 }], []).members,
    ).toEqual([{ email: "a@example.com", subscribe_time: 1 }]);
  });
});
