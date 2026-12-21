/*
 * Service worker of the installable mail server app. It shows push
 * notifications and opens the app when one is clicked. It deliberately
 * handles no `fetch` events: every request goes to the network as usual, so
 * the app never serves stale pages or API responses from a cache.
 *
 * Served with `Cache-Control: no-cache` (next.config.ts) so updates apply on
 * the next visit.
 */

const DEFAULT_ICON = "/api/branding/app-icon/192";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/** A same-origin path to open, or the admin dashboard. */
function safePath(url) {
  if (typeof url !== "string" || !url.startsWith("/") || url.startsWith("//")) {
    return "/admin";
  }
  return url;
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title =
    typeof payload.title === "string" && payload.title.length > 0
      ? payload.title
      : "New notification";
  const options = {
    body: typeof payload.body === "string" ? payload.body : "",
    icon: DEFAULT_ICON,
    data: { url: safePath(payload.url) },
  };
  if (typeof payload.tag === "string" && payload.tag.length > 0) {
    options.tag = payload.tag;
    // Re-alert when a notification replaces an earlier one with its tag.
    options.renotify = payload.renotify === true;
  }
  if (typeof payload.timestamp === "number") {
    options.timestamp = payload.timestamp;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    safePath(event.notification.data && event.notification.data.url),
    self.location.origin,
  );

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windows) {
        if (new URL(client.url).origin !== target.origin) continue;
        await client.focus();
        if ("navigate" in client && client.url !== target.href) {
          try {
            await client.navigate(target.href);
          } catch {
            // Uncontrolled windows cannot be navigated; focusing them is enough.
          }
        }
        return;
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
