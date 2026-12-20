import { describe, expect, test } from "bun:test";
import {
  deliverToEachRecipient,
  describeDeliverySummary,
} from "../per-recipient-delivery";

describe("deliverToEachRecipient", () => {
  test("delivers to each recipient separately, in order, pausing between them", async () => {
    const delivered: string[] = [];
    const pauses: number[] = [];
    const summary = await deliverToEachRecipient(
      ["a@example.com", "b@example.com", "c@example.com"],
      async (recipient) => {
        delivered.push(recipient);
      },
      { intervalMs: 10, sleep: async (ms) => void pauses.push(ms) },
    );
    expect(delivered).toEqual(["a@example.com", "b@example.com", "c@example.com"]);
    expect(pauses).toEqual([10, 10]);
    expect(summary).toEqual({ recipient_count: 3, delivered_count: 3, failed: [] });
  });

  test("keeps going after a failure and reports who failed", async () => {
    const delivered: string[] = [];
    const summary = await deliverToEachRecipient(
      ["a@example.com", "b@example.com", "c@example.com"],
      async (recipient) => {
        if (recipient === "b@example.com") throw new Error("rate limited");
        delivered.push(recipient);
      },
      { intervalMs: 0 },
    );
    expect(delivered).toEqual(["a@example.com", "c@example.com"]);
    expect(summary).toEqual({
      recipient_count: 3,
      delivered_count: 2,
      failed: [{ email: "b@example.com", error: "rate limited" }],
    });
  });

  test("describes a thrown non-error", async () => {
    const summary = await deliverToEachRecipient(
      ["a@example.com"],
      async () => {
        throw undefined;
      },
      { intervalMs: 0 },
    );
    expect(summary.failed[0]?.error).toContain("unknown error");
  });

  test("does nothing for no recipients", async () => {
    expect(await deliverToEachRecipient([], async () => {}, { intervalMs: 0 })).toEqual({
      recipient_count: 0,
      delivered_count: 0,
      failed: [],
    });
  });
});

describe("describeDeliverySummary", () => {
  test("never names a member", () => {
    expect(
      describeDeliverySummary({ recipient_count: 2, delivered_count: 2, failed_count: 0 }, "News"),
    ).toBe("Sent to 2 members of the mailing list 'News', one email each.");
    expect(
      describeDeliverySummary({ recipient_count: 3, delivered_count: 2, failed_count: 1 }, "News"),
    ).toBe(
      "Sent to 2 of 3 members of the mailing list 'News', one email each; 1 could not be sent (see the email send log).",
    );
  });
});
