# Connecting AI agents to the mail server (MCP)

The mail server is an [MCP](https://modelcontextprotocol.io) server: admins can
connect Claude Code, claude.ai, Claude Desktop or any other MCP client to it and
ask about the mailing lists, email templates, test emails and mail transports in
plain language ("who is on the Newsletter list?", "which lists is
alice@example.com on?", "show me the password reset email with a 15 minute
link", "what did the last test email to bob@example.com say?"), and have it
send email once you approve it ("send the beta testers a note that the beta
ends Friday").

- **Endpoint:** `https://<your-mail-server>/mcp` (Streamable HTTP; both the
  2026-07-28 protocol and 2025-era clients are served).
- **Who may connect:** admins only. Each person signs in with their own account
  through OAuth; the server checks, on every request, that the token is valid,
  not revoked, and belongs to a user with the admin flag.
- **What it can do:** read, and send email you approve. Every tool only
  reads except `send_email`, which sends an email the way an admin's
  `POST /api/send` does, after you have approved it (see
  [Sending email](#sending-email)). No tool changes lists, subscribers,
  templates, transports, API keys or settings (rendering a template sends
  nothing).
- **Scopes:** each tool requires an API scope (below), which the agent asks
  for when you sign in. A token without a tool's scope gets `403
  insufficient_scope` for that tool, so an agent can only use what you granted.

The admin console has a page with this deployment's exact URL and copy-paste
commands: **`/admin/mcp`** ("Connect an AI agent (MCP)" on the dashboard).

## Tools

| Tool | What it answers | Scope |
| --- | --- | --- |
| `list_mailing_lists` | Every mailing list (public and private) with its `member_count` and `unsubscribed_count`. | `mail:mailing-lists.read` |
| `list_mailing_list_members` | Who is in one list, with when each confirmed their subscription (`consent_confirmed_at`, null when there is no consent record). Default: active members. `status: "unsubscribed"` or `"all"` widens it. Paged (`limit` up to 250, default 100; follow `next_offset`). | `mail:subscribers.read` |
| `find_subscriber_memberships` | Which lists one email address is in (case-insensitive), and whether it is still active in each. | `mail:subscribers.read` |
| `list_email_templates` | Every email template: its ID, what it is for, the props it takes, and sample props. | `mail:templates.read` |
| `render_email_template` | Renders a template with the `props` you give (default: its sample props) to the HTML and plain text an email would carry; `format: "text"` or `"html"` returns one. Props that don't fit are a tool error naming the prop. Sends nothing. | `mail:templates.read` |
| `list_test_emails` | The emails the fake-send `test-database-transport` captured instead of delivering, newest first: sender, recipients, subject, attachments (no bodies). Paged (`limit` up to 100, default 20; follow `next_offset`). | `mail:test-emails.read` |
| `read_test_email` | One captured email in full: HTML and text bodies and attachments (their base64 bytes only with `include_attachment_content`). | `mail:test-emails.read` |
| `list_mail_transports` | Each transport (`resend`, `smtp`, `test-database-transport`): whether it is configured, enabled and the default. Never credentials; there is no tool that changes a transport. | `mail:transports.read` |
| `send_email` | Sends an email (a template with its props, or `text` + `html`) to up to 50 addresses (`to`, plus `cc` / `bcc`) or a mailing list's active members (`mailing_list_id`, at most 50; one email per member with an unsubscribe footer, no `cc` / `bcc`; a public list needs the sender identification set at `/admin/settings`), from the default sender or `from`, through the default transport or `transport`. **Asks you first**: see [Sending email](#sending-email). | `mail:send` |

The scopes are defined in `api-scopes.json` (synced to the auth server; see setup step 4)
and `src/lib/mail-server-api-scopes.ts`. Connecting and listing the tools need
no scope; a call to a tool whose scope the token lacks is answered with HTTP
`403` and `WWW-Authenticate: Bearer error="insufficient_scope",
scope="<the tool's scope>", resource_metadata="..."`, so the client can ask
you for it (step-up authorization). The `401` that starts sign-in names every
tool's scope (`scope="mail:mailing-lists.read mail:subscribers.read
mail:templates.read mail:test-emails.read mail:transports.read mail:send"`), and
`/.well-known/oauth-protected-resource` lists all of this API's scopes in
`scopes_supported`.

**Membership** means exactly who a send to the list reaches: the list's
subscribers minus every address that has unsubscribed from it (compared
case-insensitively). Unsubscribing never deletes the subscriber row; the MCP
tools, `/api/send`, `GET /api/mailing-lists/subscribers` and the
`/admin/subscribers/...` page all apply the same rule, and the last two list
unsubscribed addresses too, marked `unsubscribed`. The rule lives in one place,
`src/lib/mail-db/mailing-list-membership.ts`.

Results contain subscribers' email addresses, and test emails their full
content (including links meant for their recipients, such as password reset
links in test sends). They go to the model provider of whichever agent you
connect, like anything else you paste into it.

## Sending email

`send_email` sends real email that cannot be recalled, so you are asked before
every send:

- **By the agent.** The tool's description tells the agent to show you the
  complete email (sender, every recipient, for a mailing list its name and
  member count, the subject and the content, a template rendered with
  `render_email_template`) and ask for your explicit permission before every
  send, never to send on its own initiative, and to ask again for each further
  email or change. It must also pass `user_approved: true`, recording that you
  approved the email. The tool is annotated as destructive and open-world
  (`destructiveHint`, `openWorldHint`), so MCP clients that confirm such tool
  calls with you do so too.
- **By the server, when your client supports it.** A client on the 2026-07-28
  protocol that declares form elicitation is asked by the server itself to
  have you confirm: it shows you the sender, recipients (a mailing list by
  name and member count), subject, transport and the email's plain text, and
  nothing is sent unless you accept with "Send this email" ticked. You confirm
  that exact email: if it changes before you answer (say the list gains a
  member), you are asked again. The result then says `confirmed_by: "user"`.
  The model cannot answer this confirmation; the client puts it to you.
- **Other clients** (2025-era clients, which this stateless server cannot ask
  in the middle of a call, and clients without elicitation) rely on the
  agent asking you and on the client's own approval of the call; the result
  says `confirmed_by: "agent"`.

These protect you from an agent sending on its own; they are not a security
boundary against whoever holds the token, since a token with `mail:send` may
also call `POST /api/send`. Grant `mail:send` only to agents that should send
mail: the consent screen lets you leave it unticked, and the agent can still
use every other tool.

A send is an administrator's send: the same checks as `POST /api/send`
(transport configured and enabled, at most 50 recipients, a mailing list with
1 to 50 active members), no API-key scopes, and no attachments. It is
recorded in the email send log (`/admin/email-send-log`) without an API key,
and the server log attributes it to your user ID and the MCP client.

## One-time setup (operators)

MCP clients find out how to sign in from the server itself (RFC 9728 protected
resource metadata). That needs two things.

### 1. Set `SCHEMAVAULTS_RESOURCE_URL`

Set it to the mail server's public origin, e.g.

```bash
SCHEMAVAULTS_RESOURCE_URL="https://mail.example.com"
```

`https` is required outside development and test. Redeploy, then check that the
metadata is published (without it, `/.well-known/oauth-protected-resource`
answers 404 and no MCP client can sign in):

```bash
curl https://mail.example.com/.well-known/oauth-protected-resource
```

The answer names this resource, the auth server (`SCHEMAVAULTS_AUTH_SERVER_URL`)
and the API's scopes (`scopes_supported`). An unauthenticated request to `/mcp`
answers `401` with `WWW-Authenticate: Bearer ..., scope="...",
resource_metadata="..."` pointing at it.

Token verification needs the same settings as the REST API
(`SCHEMAVAULTS_API_SERVER_ID`, `SCHEMAVAULTS_AUTH_SERVER_URL`,
`SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY`); nothing else is MCP-specific.

### 2. Configure the API server on the auth server

On the SchemaVaults auth server, open this mail server's API server (its ID is
`SCHEMAVAULTS_API_SERVER_ID`, default `schemavaults-mail`) and:

1. **Register the resource URL's origin as one of the API server's domains**
   (`exact` matching is enough, since the resource URL is the origin). Otherwise
   token requests fail with `invalid_target`.
2. **Allow dynamic clients** (`allow_dynamic_clients`) if agents should register
   themselves (RFC 7591 dynamic client registration). Claude Code does this by
   default, and so does claude.ai's "Automatic registration (DCR)". If you'd
   rather not allow it, register an OAuth client for each agent instead and
   give people its client ID (see below).
3. Make sure everyone who should connect has the **admin** flag. Others get
   `403 Administrator access required`.
4. **The API scopes must exist on the auth server.** CI syncs `api-scopes.json`
   on every push to `main` once the repository sets the variable
   `SCHEMAVAULTS_API_SERVER_ID` and the secret
   `SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY` (the `sync-scopes` job). A
   deployment CI does not deploy, such as a white-labelled Vercel project,
   sets `SYNC_API_SCOPES_ON_BUILD=true` instead, and its Production build
   syncs them. The manifest lets dynamically registered clients be granted
   only the tools' scopes (`allow_dynamic_clients: true` on
   `mail:mailing-lists.read`, `mail:subscribers.read`, `mail:templates.read`,
   `mail:test-emails.read`, `mail:transports.read` and `mail:send`); an
   agent registered that way can send email you approve, but can't be
   granted the admin console's other scopes (changing lists, API keys,
   settings or transports, the send log). A pre-registered client is
   limited by its app's scope allowances on the auth server instead.

### 3. Reachability

claude.ai connectors (and so Claude Desktop and the mobile apps) call the
server from Anthropic's cloud: it must be reachable from the public internet on
port 443. If it sits behind a firewall, allowlist
[Anthropic's IP ranges](https://platform.claude.com/docs/en/api/ip-addresses).
Claude Code connects from the admin's own machine, so the server only needs to
be reachable from there.

## Connect Claude Code

```bash
claude mcp add --transport http --scope user mail https://mail.example.com/mcp
```

Then, in Claude Code, run `/mcp`, pick `mail` and sign in in the browser window
that opens. Claude Code registers itself with the auth server (dynamic client
registration) and keeps the tokens refreshed. Check the connection with
`claude mcp list` (`✔ Connected`) or `claude mcp get mail`.

- `--scope user` makes the server available in all your projects. Use
  `--scope project` to share it with a repository instead: it writes
  `.mcp.json` (no secrets; each person signs in for themselves):

  ```json
  { "mcpServers": { "mail": { "type": "http", "url": "https://mail.example.com/mcp" } } }
  ```

- **Pre-registered OAuth client** (when dynamic clients are not allowed):
  register a client on the auth server with the redirect URI
  `http://localhost:8080/callback`, then

  ```bash
  claude mcp add --transport http --scope user \
    --client-id <client-id> --client-secret --callback-port 8080 \
    mail https://mail.example.com/mcp
  ```

  (`--client-secret` prompts for the secret; leave it out for a public client.)
- Sign out with `claude mcp logout mail` (run it before `claude mcp remove mail`:
  removing a server doesn't revoke its tokens).
- Don't configure a static `--header "Authorization: Bearer ..."`: access tokens
  expire, and API keys (`svlts_mail_pk_...`) are not accepted here.

## Connect claude.ai (and Claude Desktop, mobile)

**For yourself:** Customize → Connectors → **+ Add** → **Add custom connector**,
then enter a name and `https://mail.example.com/mcp`.

**For your whole organization** (Team: Owners; Enterprise: Owners or a role that
can manage connectors): Organization settings → Connectors → **Add** → Custom →
Web, with the same URL. Members then connect it from their own connector list,
each signing in with their own account (only admins of the mail server get in).

For the sign-in method, choose:

- **Automatic registration (DCR)**, when the auth server allows dynamic clients,
  or
- **Your own OAuth client**: register a client on the auth server with the
  redirect URI `https://claude.ai/api/mcp/auth_callback` and enter its client ID
  (and secret, for a confidential client).

Choose "Claude's OAuth client (CIMD)" only if your auth server supports OAuth
Client ID Metadata Documents. Authentication settings can't be edited after a
connector is added; remove and re-add it instead.

Connectors added on claude.ai also appear in Claude Desktop and the mobile apps,
and in Claude Code when it is signed in with the same claude.ai account (see
`/mcp`). If Claude Code has its own `mail` server with the same URL, that one wins.

## Other MCP clients

Any client that speaks Streamable HTTP and the MCP authorization spec works:
it reads the `resource_metadata` from the `401`, discovers the auth server,
signs the user in with the authorization code flow + PKCE, and requests the token
for the `resource` the metadata names (RFC 8707). The token goes in
`Authorization: Bearer <token>`; the endpoint never uses browser cookies.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| The client never offers to sign in; `/.well-known/oauth-protected-resource` is 404 | `SCHEMAVAULTS_RESOURCE_URL` is unset. Set it and redeploy. |
| Sign-in fails with `invalid_target` | The resource URL's origin isn't one of the API server's domains on the auth server. |
| "does not support dynamic client registration", or registration is refused | Dynamic clients aren't allowed for the API server. Allow them, or use a pre-registered client. |
| `403` `Administrator access required` | The signed-in account isn't an admin. |
| `403` `insufficient_scope` on a tool call | The token wasn't granted that tool's scope (the challenge names it). Sign in again and grant it. If it is never offered, check the scope exists on the auth server (the CI scope sync) and that the client may be granted it (dynamic clients: `allow_dynamic_clients` in `api-scopes.json`). |
| `401` `token_revoked` | The session was signed out or revoked. Sign in again (`/mcp` → re-authenticate in Claude Code; reconnect the connector on claude.ai). |
| `403` `Invalid Origin` | A browser-based client on another origin. Use a non-browser client (Claude Code, claude.ai). |
| `500` on every request | Token verification isn't configured (`SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY`, see the server log) or the auth server is unreachable: every request is checked for revocation there, and an outage fails closed. |
| A big list comes back in parts | `list_mailing_list_members` pages its results; agents follow `next_offset`. |

## Security notes

- Every request is authenticated like the REST API's admin operations:
  signature and audience, revocation (checked with the auth server each time),
  and the admin flag. Only the `Authorization` header counts, never the admin
  console's session cookie, and browser requests from other origins are refused.
- The access token an agent holds only carries the scopes it was granted: the
  REST API accepts it too (its audience is the resource URL), but only for
  operations requiring a scope it carries (every operation an access token
  can call requires one). An agent that signed in for the tools can read
  mailing lists, subscribers, templates, test emails and transports and, with
  `mail:send`, send email (through `send_email` or `POST /api/send`), nothing
  else: it cannot change anything. Leave `mail:send` unticked for agents that
  only need to read, and sign an agent out (`claude mcp logout`, or
  disconnect the connector) when it no longer needs access.
- Mail-server API keys are not accepted: they only send mail, within their
  scopes, while these tools reveal subscribers' addresses.

## For developers

- `src/app/mcp/route.ts` serves the endpoint (outside `/api`: it isn't an
  OpenAPI operation). `src/lib/mcp/server.ts` builds a fresh MCP server per
  request (stateless, so it runs on serverless hosts) with
  `@modelcontextprotocol/server`'s `createMcpHandler`; `src/lib/mcp/auth.ts`
  authenticates with the operations runtime's `resolveAuth` and the REST API's
  credential resolvers. The tools live in `src/lib/mcp/*-tools.ts`
  (mailing lists, templates, test emails, transports, sending), sharing
  `tool-helpers.ts`; their database reads and the sender are
  `McpToolDataSources` (`server.ts`), which tests replace with fakes.
- `send_email` (`send-email-tools.ts`) builds a `POST /api/send` body,
  validates it with the same schema and sends it with the same
  `prepareSend()` / `dispatchPreparedSend()` (`src/lib/send-request/`) as
  an admin's request. Its confirmation (`send-email-confirmation.ts`)
  returns an `input_required` result with a form elicitation when the
  request's client capabilities declare `elicitation.form`, binding the
  answer to a digest of the summary in `requestState`.
- A new tool: register it in `src/lib/mcp/` with zod `inputSchema` /
  `outputSchema` (from `@/lib/zod-openapi`), read-only `annotations` when it
  is, its scope gate (`toolScope(name)`: the SDK's `scopeChallenge` plus the
  tool's own check), and a generic tool error (never the raw exception) when a
  read fails. Add it with its scope to `MCP_TOOL_CATALOG`
  (`src/lib/mcp/tool-catalog.ts`, shown on `/admin/mcp`) and the table here. A
  new scope goes in `src/lib/mail-server-api-scopes.ts` and `api-scopes.json`
  (with `allow_dynamic_clients: true`, which a test requires of every tool's
  scope — and of no other scope).
- `src/lib/mcp/__tests__/mcp-server.test.ts` drives the endpoint with the real
  MCP client over both protocol eras, plus raw 2025-era JSON-RPC;
  `mcp-read-tools.test.ts` covers the template, test email and transport
  tools, and `mcp-send-email-tool.test.ts` the sending tool (accepted,
  declined and changed confirmations, clients that cannot elicit, input
  validation, failures).
