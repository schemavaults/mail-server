# @schemavaults/mail-server

## Welcome 👋

This is an application that manages mailing lists and e-mail templates. Allows sending transactional mail or marketing mail via the [`@schemavaults/send-email`](https://github.com/schemavaults/send-email) package.

## Connecting AI agents (MCP)

The server exposes read-only mailing list tools over MCP at `/mcp`, for admins'
AI agents (Claude Code, claude.ai connectors, ...). See [docs/mcp.md](./docs/mcp.md)
for the setup, and `/admin/mcp` in the admin console for copy-paste instructions.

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
