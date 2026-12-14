# @schemavaults/mail-server

## Welcome 👋

This is an application that manages mailing lists and e-mail templates. Allows sending transactional mail or marketing mail via the [`@schemavaults/send-email`](https://github.com/schemavaults/send-email) package.

## Connecting AI agents (MCP)

The server exposes read-only mailing list tools over MCP at `/mcp`, for admins'
AI agents (Claude Code, claude.ai connectors, ...). See [docs/mcp.md](./docs/mcp.md)
for the setup, and `/admin/mcp` in the admin console for copy-paste instructions.

## API scopes

Every signed-in action (each authenticated `/api` operation and each MCP tool)
requires one of the mail server's OAuth API scopes, such as `mail:send` or
`mail:subscribers.read`. They are listed in [`api-scopes.json`](./api-scopes.json)
(and, for the code, in `src/lib/mail-server-api-scopes.ts`), and CI defines them
on the SchemaVaults auth server on every push to `main` (the `sync-scopes` job).
That job needs the repository secret `SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY`;
the repository variables `SCHEMAVAULTS_API_SERVER_ID` and
`SCHEMAVAULTS_AUTH_SERVER_URL` override its defaults (`schemavaults-mail` on
`https://auth.schemavaults.com`). To sync by hand, with those variables set:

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
