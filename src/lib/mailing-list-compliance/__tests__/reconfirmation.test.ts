import { describe, expect, test } from "bun:test";
import { planReconfirmation } from "../reconfirmation";

const NOW = 1_000_000;

describe("planReconfirmation", () => {
  test("emails only members without a consent record", () => {
    expect(
      planReconfirmation({
        members: [
          { email: "a@example.com" },
          { email: "b@example.com", consent_confirmed_at: 5 },
          { email: "c@example.com", consent_confirmed_at: null },
        ],
        outstandingRequests: [],
        now: NOW,
        limit: 50,
      }),
    ).toEqual({
      to_email: ["a@example.com", "c@example.com"],
      without_consent_count: 2,
      already_requested_count: 0,
      remaining_count: 0,
    });
  });

  test("skips members with an unexpired, unconfirmed request (case-insensitively)", () => {
    const plan = planReconfirmation({
      members: [{ email: "A@example.com" }, { email: "b@example.com" }, { email: "c@example.com" }],
      outstandingRequests: [
        { email: "a@example.com", expires_at: NOW + 1, confirmed_at: null },
        // Expired: asked again.
        { email: "b@example.com", expires_at: NOW, confirmed_at: null },
        // Confirmed but no consent record (e.g. confirmed before records were kept): asked again.
        { email: "c@example.com", expires_at: NOW + 1, confirmed_at: NOW - 1 },
      ],
      now: NOW,
      limit: 50,
    });
    expect(plan.to_email).toEqual(["b@example.com", "c@example.com"]);
    expect(plan.already_requested_count).toBe(1);
  });

  test("emails at most `limit` per run and counts the rest", () => {
    const members = Array.from({ length: 7 }, (_, i) => ({ email: `m${i}@example.com` }));
    const plan = planReconfirmation({ members, outstandingRequests: [], now: NOW, limit: 3 });
    expect(plan.to_email).toEqual(["m0@example.com", "m1@example.com", "m2@example.com"]);
    expect(plan.remaining_count).toBe(4);
  });

  test("a second run after the first emails the next batch, never the same member", () => {
    const members = Array.from({ length: 5 }, (_, i) => ({ email: `m${i}@example.com` }));
    const first = planReconfirmation({ members, outstandingRequests: [], now: NOW, limit: 3 });
    const second = planReconfirmation({
      members,
      outstandingRequests: first.to_email.map((email) => ({
        email,
        expires_at: NOW + 10,
        confirmed_at: null,
      })),
      now: NOW + 1,
      limit: 3,
    });
    expect(second.to_email).toEqual(["m3@example.com", "m4@example.com"]);
    expect(second.remaining_count).toBe(0);
  });
});
