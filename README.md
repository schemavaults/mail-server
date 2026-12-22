# @schemavaults/mail-server

## Welcome 👋

This is an application that manages mailing lists and e-mail templates. Allows sending transactional mail or marketing mail via the [`@schemavaults/send-email`](https://github.com/schemavaults/send-email) package.

## Connecting AI agents (MCP)

The server exposes tools over MCP at `/mcp` for admins' AI agents (Claude Code,
claude.ai connectors, ...): read-only tools over mailing lists and their
members, email templates and their rendering, captured test emails and mail
transports, and `send_email`, which sends an email only after the user has
approved it (the agent is told to ask first, and clients that support MCP
elicitation also show the user a confirmation from the server). See
[docs/mcp.md](./docs/mcp.md) for the setup, and `/admin/mcp` in the admin
console for copy-paste instructions.

## Mailing lists and CASL

Email sent to a mailing list goes out as one email per member (cc/bcc are
refused), each ending with a footer that says why the member gets it, gives
their personal unsubscribe link, and identifies the sender, and each carrying
`List-Unsubscribe` / `List-Unsubscribe-Post` headers for one-click
unsubscribes. Before sending to a **public** mailing list, an administrator
must fill in the sender's business name, mailing address and contact at
`/admin/settings` (Sender identification); real sends to public lists are
refused until all three are set. Private lists and dry runs are not affected.

Joining a list sends a request for consent; confirming it records when and
for what the member consented. Members who joined before consent was
recorded have none: `/admin/subscribers/<list>` shows them and can email
them a request to confirm, in batches of 50 (`POST /api/mailing-lists/reconfirm`).

## Installable app and push notifications

The admin console can be installed to a phone's home screen or a desktop as
an app (PWA), with the deployment's own name and icon: the app icon is drawn
from the uploads on `/admin/branding` (a dedicated app icon, else the logo,
else the favicon). Admins can turn on push notifications per device at
`/admin/notifications`, send themselves a test notification, and choose to be
sent a summary of mailing list sign-ups at most once an hour, day or week.
Push notifications need a VAPID key pair and subject, set up at
`/admin/settings`, and the summaries a scheduler calling
`/api/cron/push-notification-summaries` with the deployment's `CRON_SECRET`
(the official deployment's CI schedules it daily at 5 PM EST; every other
deployment schedules its own). See
[docs/push-notifications.md](./docs/push-notifications.md).

## API scopes

Every signed-in action (each authenticated `/api` operation and each MCP tool)
requires one of the mail server's OAuth API scopes, such as `mail:send` or
`mail:subscribers.read`. They are listed in [`api-scopes.json`](./api-scopes.json)
(and, for the code, in `src/lib/mail-server-api-scopes.ts`). They have to be
defined on the SchemaVaults auth server before the code requiring them is
deployed, in one of these ways:

- **CI**: the `sync-scopes` job syncs them on every push to `main`, when the
  repository sets the variable `SCHEMAVAULTS_API_SERVER_ID` and the secret
  `SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY` (Settings > Secrets and
  variables > Actions); the optional variable `SCHEMAVAULTS_AUTH_SERVER_URL`
  names an auth server other than `https://auth.schemavaults.com`. Without
  them the job is skipped.
- **The deployment's build** (e.g. a white-labelled Vercel project this CI
  does not deploy): set `SYNC_API_SCOPES_ON_BUILD=true`, and `bun run build`
  syncs them with the deployment's own `SCHEMAVAULTS_API_SERVER_ID`,
  `SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY` and
  `SCHEMAVAULTS_AUTH_SERVER_URL` before building. On Vercel only Production
  builds sync. The build fails if the flag is on and the sync cannot run or
  fails.
- **By hand**, with those settings in the environment:

```bash
bun run scopes:sync --dry-run
```

The sync never deletes a scope: one removed from the manifest is reported and
must be deleted in the auth server console.

## Install Dependencies

To install dependencies:

```bash
bun install
```

## Required Environment Variables

See the [.env.example](./.env.example) file for required environment variables.

## Development

```bash
bun run dev
```

## Build App

```bash
bun run build
```

## Database Migrations

### Build Migrations
```bash
bun run build:migrations
```

### Apply Migrations

Add database credentials to .env.production and run:
```bash
bun run migrate:production
```
