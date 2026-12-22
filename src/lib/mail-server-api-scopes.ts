// NOT server-only: the auth provider (client) asks for these at sign-in and
// /admin/mcp shows them. `@schemavaults/auth-common/scopes` has no runtime
// dependencies, so this stays cheap in a client bundle.
import {
  defineScopes,
  oidcScopes,
  type ScopeDefinition,
} from "@schemavaults/auth-common/scopes";

/**
 * The OAuth scopes ("API scopes") this mail server defines on the auth
 * server. Every operation that accepts a SchemaVaults access token requires
 * one (`requiredScopes`, src/app/api/**), and so does every MCP tool
 * (src/lib/mcp/), so a token only reaches what it was granted: the mail
 * server's own sign-in asks for all of them (`MAIL_SERVER_SIGN_IN_SCOPE`),
 * an AI agent only for what its tools need.
 *
 * Not to be confused with an API key's audience / sender / transport
 * restrictions (src/lib/api-keys/), which the admin console also calls
 * "scopes".
 *
 * `api-scopes.json` at the repository root is the manifest CI syncs to the
 * auth server (`bun run scopes:sync`); a test keeps it equal to this list.
 * Add a scope here AND there, and let the sync run before code requiring
 * it is deployed: the auth server cannot grant a scope it does not know.
 */
export const mailServerApiScopes = defineScopes({
  send: {
    scope: "mail:send",
    description: "Send email, including to mailing lists",
  },
  templatesRead: {
    scope: "mail:templates.read",
    description: "View the email templates and render previews of them",
  },
  mailingListsRead: {
    scope: "mail:mailing-lists.read",
    description:
      "View every mailing list, private ones included, and how many people are in each",
  },
  mailingListsWrite: {
    scope: "mail:mailing-lists.write",
    description:
      "Create mailing lists and ask their members to confirm their subscription",
  },
  subscribersRead: {
    scope: "mail:subscribers.read",
    description:
      "View the email addresses subscribed to mailing lists, and who unsubscribed",
  },
  testEmailsRead: {
    scope: "mail:test-emails.read",
    description:
      "Read the emails captured by the test transport, content included",
  },
  sendLogRead: {
    scope: "mail:send-log.read",
    description: "View the email send log and email traffic statistics",
  },
  apiKeysRead: {
    scope: "mail:api-keys.read",
    description:
      "View the API keys and the recipients, senders and transports each may use",
  },
  apiKeysWrite: {
    scope: "mail:api-keys.write",
    description:
      "Create, rename and revoke API keys, and change the recipients, senders and transports each may use",
  },
  transportsRead: {
    scope: "mail:transports.read",
    description: "View the mail transports and which of them are enabled",
  },
  transportsWrite: {
    scope: "mail:transports.write",
    description: "Enable or disable mail transports",
  },
  corsOriginsRead: {
    scope: "mail:cors-origins.read",
    description: "View the web origins allowed to call the API from a browser",
  },
  corsOriginsWrite: {
    scope: "mail:cors-origins.write",
    description:
      "Allow or remove the web origins that may call the API from a browser",
  },
  brandingWrite: {
    scope: "mail:branding.write",
    description: "Upload or remove the custom logo, favicon and app icon",
  },
  settingsRead: {
    scope: "mail:settings.read",
    description: "View the deployment settings",
  },
  settingsWrite: {
    scope: "mail:settings.write",
    description: "Change the deployment settings",
  },
  notificationsRead: {
    scope: "mail:notifications.read",
    description:
      "View your push notification devices and notification preferences",
  },
  notificationsWrite: {
    scope: "mail:notifications.write",
    description:
      "Turn push notifications on or off for your devices, change your notification preferences and send yourself a test notification",
  },
});

/** Every API scope, in catalogue order (the manifest's order). */
export const MAIL_SERVER_API_SCOPE_LIST: readonly ScopeDefinition[] =
  Object.values(mailServerApiScopes);

/**
 * What every sign-in to the mail server's own web app asks for: the OIDC
 * scopes it always asked for plus every API scope, so the admin console's
 * tokens can call each operation it offers. Sent with the API server id as
 * the RFC 8707 `resource` (see client-app-logic-providers.tsx).
 */
export const MAIL_SERVER_SIGN_IN_SCOPE: readonly ScopeDefinition[] = [
  oidcScopes.openid,
  oidcScopes.email,
  oidcScopes.profile,
  ...MAIL_SERVER_API_SCOPE_LIST,
];

/**
 * The scopes a mail-server API key (`svlts_mail_pk_...`) holds, always and
 * only these: keys exist to send mail (within their audience, sender and
 * transport restrictions), so they may also list the templates and read
 * what the test transport captured. The key resolver hands them to the
 * principal, so an operation requiring any other scope refuses API keys
 * like it refuses an access token without it.
 */
export const MAIL_API_KEY_SCOPES: readonly ScopeDefinition[] = [
  mailServerApiScopes.send,
  mailServerApiScopes.templatesRead,
  mailServerApiScopes.testEmailsRead,
];

/**
 * The scopes a scheduler presenting the deployment's `CRON_SECRET` holds
 * (see `schedulerOrAdminAuth`): sending the admins' due notification
 * summaries, which changes nobody's settings and never notifies anyone more
 * often than they chose.
 */
export const SCHEDULER_SCOPES: readonly ScopeDefinition[] = [
  mailServerApiScopes.notificationsWrite,
];
