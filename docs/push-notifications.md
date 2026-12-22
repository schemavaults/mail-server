# Push notifications and the installable app

The mail server can be installed to a phone's home screen or a desktop as an
app (a Progressive Web App), and it can send admins push notifications. The
first notification is the **mailing list sign-up summary**: how many people
joined your mailing lists, at most once an hour, day or week, and never when
nobody joined.

## For admins

Open **Notifications** (`/admin/notifications`) in the admin console:

1. **Turn on notifications** for the device you are using. The browser asks
   for permission first. Repeat on every device (browser or installed app)
   you want notifications on; each is listed under **Your devices**, where you
   can send a test notification or remove one.
2. Under **Mailing list sign-ups**, turn the summaries on, choose how often
   (at most once an hour, day or week) and which lists (every list, or the
   ones you choose). Sign-ups are counted from the moment you turn summaries
   on. A new summary replaces the previous one on your device instead of
   piling up.
3. **Install the app** shows the browser's install button where it has one,
   and step-by-step instructions on iPhone and iPad.

**iPhone and iPad** deliver web push notifications only to apps added to the
Home Screen (iOS/iPadOS 16.4 or later): in Safari, tap Share, then **Add to
Home Screen**, open the app from the Home Screen (it opens on the homepage;
sign in if you need to), go to **Notifications** and turn notifications on
there.

Devices and preferences belong to each admin: turning summaries on does not
change what other admins get.

## For operators

### 1. Set up VAPID

Push services (Apple, Google, Mozilla) accept notifications only from servers
that identify themselves with a VAPID key pair (RFC 8292). In **Settings**
(`/admin/settings`), **Push notifications**:

- **Subject**: a `mailto:` address (or an `https:` URL) push services can
  contact you at. It defaults to `mailto:` + `BRAND_SUPPORT_EMAIL`.
- **Generate keys and save** creates the key pair on the server. The private
  key is stored in the `WEB_PUSH_SETTINGS` table and never sent to a browser.
  Alternatively, **Import keys** takes an existing pair in the format
  `web-push generate-vapid-keys` prints (both base64url); the pair is checked
  before it is saved.

Push notifications work once both are set. The same can be done through the
API: `PUT /api/admin/push-notifications/vapid` (scope `mail:settings.write`).

**Replacing the key pair** (generating new keys or importing another pair)
removes every device's subscription, because browsers subscribed with the old
public key: every admin turns notifications on again. **Turn push
notifications off** deletes the keys and subject and every subscription, and
keeps admins' preferences.

### 2. Schedule the summaries

A sign-up sends the summaries that are due right away, so the first sign-up
after a quiet period is reported at once. Sign-ups that follow within the
period are reported by the next summary, which a scheduler triggers by
calling `/api/cron/push-notification-summaries` (GET or POST). A call only
sends what is due, so calling it more often never notifies anyone more often
than they chose. How often it is called bounds how late those later sign-ups
are reported: hourly keeps every summary on time; called daily, they wait for
the next sign-up after the admin's period or for the next call, whichever
comes first.

The scheduler authenticates with a shared secret: set the deployment's
`CRON_SECRET` environment variable to a random string of at least 16
characters, and send it as a bearer token:

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://mail.example.com/api/cron/push-notification-summaries
```

An admin's access token with the `mail:notifications.write` scope is accepted
too.

**The official deployment** is published to Vercel by this repository's CI
(the `publish` job, `.github/workflows/publish-production.yml`), which adds
the official deployment's `vercel.json`
(`.github/vercel-production/vercel.json`): Vercel Cron calls the endpoint
daily at 22:00 UTC, which is 5 PM EST (6 PM EDT). Only that job puts the file
in place, so it applies to no other deployment.

**Every other deployment, white-labelled ones included, schedules its own
calls.** Any scheduler that can send the request above works (a GitHub Actions
`schedule` workflow in your own repository, your platform's cron, ...). On
Vercel, Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically
when `CRON_SECRET` is set; its cron jobs are defined in the `vercel.json` of
the deployment, for example from your own fork or deploy pipeline (Hobby
plans run them at most daily, at some time within the scheduled UTC hour; Pro
plans hourly or more often):

```json
{
  "crons": [
    { "path": "/api/cron/push-notification-summaries", "schedule": "0 * * * *" }
  ]
}
```

Do not commit a `vercel.json` to the root of this repository: every
deployment built from it would pick it up (a unit test refuses one).

### 3. Branding the app

The installed app takes its name from `BRAND_NAME` ("`BRAND_NAME` Mail") and
its icon from the uploads on **Branding** (`/admin/branding`): the **App
icon** if one is uploaded, else the logo, else the favicon (an `.ico`
favicon's largest image is used), else the bundled default icon. Icons are
rendered at `/api/branding/app-icon/{size}` (PNG; `variant=maskable` for
Android adaptive icons, `variant=touch` for iOS). For the best result, upload
a square PNG of at least 512×512 px as the App icon. Installed apps refresh
their icon on their own schedule, which can take a day or more.

Two optional environment variables set the app's colours:

- `BRAND_APP_THEME_COLOR`: the title bar / status bar colour (default
  `BRAND_PRIMARY_COLOR`, else `#2563eb`).
- `BRAND_APP_BACKGROUND_COLOR`: the splash screen colour and the background
  of Android and iOS icons (default `#ffffff`).

The web app manifest is served at `/manifest.webmanifest` and the service
worker at `/sw.js`. The service worker only shows notifications and opens
the app when one is clicked; it caches nothing, so the app always loads
current pages.

## Privacy

A device's push subscription (endpoint and keys) is stored in
`PUSH_SUBSCRIPTIONS` with the admin's user ID and a device label such as
"Chrome on macOS"; the endpoint is never returned by the API. Notification
payloads are encrypted for the device (RFC 8291) before they leave the
server. A summary carries counts and list names only, never subscribers'
addresses.
