import { describe, expect, it } from "bun:test";
import type { WebPushSendResult } from "@/lib/web-push/send";
import {
  deliverToUser,
  type PushSubscriptionStore,
  type SendWebPush,
  type StoredPushTarget,
} from "../deliver";

const CREDENTIALS = {
  publicKey: "public",
  privateKey: "private",
  subject: "mailto:ops@example.com",
};

function target(id: string): StoredPushTarget {
  return {
    push_subscription_id: id,
    endpoint: `https://push.example.com/${id}`,
    keys: { p256dh: "p256dh", auth: "auth" },
  };
}

function fakeStore(targets: StoredPushTarget[]) {
  const recorded = {
    listed: [] as { user_id: string; id: string | undefined }[],
    delivered: [] as string[],
    failed: [] as { push_subscription_id: string; reason: string }[],
    removed: [] as string[],
  };
  const store: PushSubscriptionStore = {
    listTargets: async (user_id, id) => {
      recorded.listed.push({ user_id, id });
      return id === undefined
        ? targets
        : targets.filter((t) => t.push_subscription_id === id);
    },
    recordDelivered: async (ids) => void recorded.delivered.push(...ids),
    recordFailed: async (failures) => void recorded.failed.push(...failures),
    remove: async (ids) => void recorded.removed.push(...ids),
  };
  return { store, recorded };
}

describe("deliverToUser", () => {
  it("sends the JSON payload to every device and records each outcome", async () => {
    const { store, recorded } = fakeStore([
      target("ok"),
      target("gone"),
      target("down"),
    ]);
    const outcomes: Record<string, WebPushSendResult> = {
      ok: { outcome: "delivered", statusCode: 201 },
      gone: { outcome: "gone", statusCode: 410, message: "expired" },
      down: { outcome: "failed", statusCode: 503, message: "x".repeat(900) },
    };
    const sent: { endpoint: string; payload: string; topic?: string }[] = [];
    const send: SendWebPush = async (subscription, payload, _c, options) => {
      sent.push({ endpoint: subscription.endpoint, payload, topic: options.topic });
      return outcomes[subscription.endpoint.split("/").pop()!]!;
    };

    const report = await deliverToUser({
      store,
      credentials: CREDENTIALS,
      user_id: "admin-1",
      notification: { title: "Hi", body: "There", url: "/admin" },
      push: { ttlSeconds: 60, topic: "mailing-list-joins" },
      send,
      now: () => 1234,
    });

    expect(report).toEqual({ devices: 3, delivered: 1, failed: 1, removed: 1 });
    expect(sent).toHaveLength(3);
    expect(JSON.parse(sent[0]!.payload)).toEqual({
      title: "Hi",
      body: "There",
      url: "/admin",
    });
    expect(sent[0]!.topic).toBe("mailing-list-joins");
    expect(recorded.listed).toEqual([{ user_id: "admin-1", id: undefined }]);
    expect(recorded.delivered).toEqual(["ok"]);
    expect(recorded.removed).toEqual(["gone"]);
    expect(recorded.failed).toHaveLength(1);
    expect(recorded.failed[0]!.reason.length).toBe(500);
  });

  it("can target one device", async () => {
    const { store, recorded } = fakeStore([target("a"), target("b")]);
    const report = await deliverToUser({
      store,
      credentials: CREDENTIALS,
      user_id: "admin-1",
      push_subscription_id: "b",
      notification: { title: "Hi", body: "", url: "/" },
      push: { ttlSeconds: 60 },
      send: async () => ({ outcome: "delivered", statusCode: 201 }),
    });
    expect(report).toEqual({ devices: 1, delivered: 1, failed: 0, removed: 0 });
    expect(recorded.delivered).toEqual(["b"]);
  });

  it("refuses a payload that would open another site", async () => {
    const { store } = fakeStore([target("a")]);
    await expect(
      deliverToUser({
        store,
        credentials: CREDENTIALS,
        user_id: "admin-1",
        notification: { title: "Hi", body: "", url: "//evil.example/" },
        push: { ttlSeconds: 60 },
        send: async () => ({ outcome: "delivered", statusCode: 201 }),
      }),
    ).rejects.toThrow();
  });

  it("does not fail the send when recording an outcome fails", async () => {
    const { store } = fakeStore([target("a")]);
    store.recordDelivered = async () => {
      throw new Error("database down");
    };
    const report = await deliverToUser({
      store,
      credentials: CREDENTIALS,
      user_id: "admin-1",
      notification: { title: "Hi", body: "", url: "/" },
      push: { ttlSeconds: 60 },
      send: async () => ({ outcome: "delivered", statusCode: 201 }),
    });
    expect(report.delivered).toBe(1);
  });
});
