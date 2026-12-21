import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Runs public/sw.js against a fake service worker global and returns its
 * event handlers and what they did.
 */
function loadServiceWorker(windows: FakeWindowClient[] = []) {
  const source = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");
  const handlers = new Map<string, (event: unknown) => void>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: "https://mail.example.com" },
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      handlers.set(type, handler);
    },
    skipWaiting: () => undefined,
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
      },
    },
    clients: {
      claim: async () => undefined,
      matchAll: async () => windows,
      openWindow: async (url: string) => {
        opened.push(url);
      },
    },
  };
  new Function("self", source)(self);

  async function dispatch(type: string, event: Record<string, unknown>) {
    const pending: Promise<unknown>[] = [];
    handlers.get(type)!({
      ...event,
      waitUntil: (promise: Promise<unknown>) => pending.push(promise),
    });
    await Promise.all(pending);
  }

  return { handlers, shown, opened, dispatch };
}

interface FakeWindowClient {
  url: string;
  focused: boolean;
  navigatedTo: string | null;
  focus: () => Promise<void>;
  navigate: (url: string) => Promise<void>;
}

function windowClient(url: string): FakeWindowClient {
  const client: FakeWindowClient = {
    url,
    focused: false,
    navigatedTo: null,
    focus: async () => {
      client.focused = true;
    },
    navigate: async (to: string) => {
      client.navigatedTo = to;
    },
  };
  return client;
}

function pushData(payload: unknown) {
  return {
    json: () => payload,
    text: () => JSON.stringify(payload),
  };
}

describe("service worker", () => {
  it("handles push and notification clicks, and no fetches", () => {
    const { handlers } = loadServiceWorker();
    expect([...handlers.keys()].sort()).toEqual([
      "activate",
      "install",
      "notificationclick",
      "push",
    ]);
  });

  it("shows a push payload as a notification with the app icon", async () => {
    const { dispatch, shown } = loadServiceWorker();
    await dispatch("push", {
      data: pushData({
        title: "3 new mailing list subscribers",
        body: "3 people joined Product updates.",
        url: "/admin/subscribers/abc",
        tag: "mailing-list-joins",
        renotify: true,
        timestamp: 1234,
      }),
    });
    expect(shown).toEqual([
      {
        title: "3 new mailing list subscribers",
        options: {
          body: "3 people joined Product updates.",
          icon: "/api/branding/app-icon/192",
          data: { url: "/admin/subscribers/abc" },
          tag: "mailing-list-joins",
          renotify: true,
          timestamp: 1234,
        },
      },
    ]);
  });

  it("always shows a notification, even for an unreadable payload", async () => {
    const { dispatch, shown } = loadServiceWorker();
    await dispatch("push", {
      data: {
        json: () => {
          throw new SyntaxError("not JSON");
        },
        text: () => "plain text",
      },
    });
    expect(shown[0]).toMatchObject({
      title: "New notification",
      options: { body: "plain text", data: { url: "/admin" } },
    });
  });

  it("never opens another origin's URL", async () => {
    const { dispatch, shown, opened } = loadServiceWorker();
    await dispatch("push", {
      data: pushData({ title: "x", url: "//evil.example/phish" }),
    });
    expect(shown[0]!.options.data).toEqual({ url: "/admin" });
    await dispatch("notificationclick", {
      notification: {
        close: () => undefined,
        data: { url: "https://evil.example/" },
      },
    });
    expect(opened).toEqual(["https://mail.example.com/admin"]);
  });

  it("focuses an open window of the app and navigates it", async () => {
    const open = windowClient("https://mail.example.com/admin");
    const other = windowClient("https://elsewhere.example/");
    const { dispatch, opened } = loadServiceWorker([other, open]);
    let closed = false;
    await dispatch("notificationclick", {
      notification: {
        close: () => {
          closed = true;
        },
        data: { url: "/admin/notifications" },
      },
    });
    expect(closed).toBe(true);
    expect(open.focused).toBe(true);
    expect(open.navigatedTo).toBe("https://mail.example.com/admin/notifications");
    expect(other.focused).toBe(false);
    expect(opened).toEqual([]);
  });
});
