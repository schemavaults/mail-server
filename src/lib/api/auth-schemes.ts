import "server-only";

import {
  defineAuthScheme,
  requireAuth,
  schemaVaultsAccessTokenBearerScheme,
  schemaVaultsAccessTokenCookieScheme,
} from "@schemavaults/openapi-operations";
import { AccessTokenCookieName } from "@schemavaults/auth-server-sdk";
import type { ScopeDefinition } from "@schemavaults/auth-common/scopes";
import { getAppId } from "@/lib/getAppId";
import { API_KEY_PREFIX } from "@/lib/api-keys/API_KEY_PREFIX";
import {
  MAIL_API_KEY_SCOPES,
  SCHEDULER_SCOPES,
} from "@/lib/mail-server-api-scopes";

// The credentials this mail server's operations accept. The schemes only
// DESCRIBE how a credential travels (they become the document's
// `components.securitySchemes`); ./auth-resolvers.ts verifies them.
//
// Every operation that accepts a SchemaVaults access token is admin-only:
// the resolvers refuse non-admin users outright (403), so the admin
// requirement holds even for operations that also accept an API key and
// therefore cannot declare the "admin" route guard.
//
// Every such operation also requires one API scope
// (src/lib/mail-server-api-scopes.ts), which the token must carry (403
// `insufficient_scope` otherwise; there is no admin bypass), so a token only
// reaches what it was granted. Both helpers below take it as a mandatory
// argument. API keys hold a fixed set of scopes (MAIL_API_KEY_SCOPES).

/** `Authorization: Bearer <access token>` issued by the auth server. */
export const accessTokenBearerScheme = schemaVaultsAccessTokenBearerScheme;

/** The first-party access-token cookie set for this API server after login. */
export const accessTokenCookieScheme = schemaVaultsAccessTokenCookieScheme(
  AccessTokenCookieName(getAppId()),
);

/** A mail-server API key (`svlts_mail_pk_...`) created at /admin/keys. */
export const mailApiKeyScheme = defineAuthScheme({
  name: "mail-server-api-key",
  title: "Mail-server API key (Bearer)",
  description:
    `A mail-server API key (\`${API_KEY_PREFIX}...\`) created by an admin at /admin/keys, sent as \`Authorization: Bearer <key>\`. ` +
    "Subject to the key's audience, sender, and transport scopes. " +
    `Holds the API scopes ${MAIL_API_KEY_SCOPES.map((scope) => `\`${scope.scope}\``).join(", ")} and no others.`,
  securityScheme: {
    type: "http",
    scheme: "bearer",
    description: `Mail-server API key (\`${API_KEY_PREFIX}...\`) created by an admin at /admin/keys.`,
  },
  challenge: 'Bearer realm="mail-server-api-key"',
});

/**
 * The deployment's `CRON_SECRET`, presented by a scheduler (Vercel Cron, a
 * GitHub Actions schedule, any cron) to run periodic work such as sending
 * the admins' due push notification summaries. Accepted only by operations
 * using {@link schedulerOrAdminAuth}.
 */
export const schedulerSecretScheme = defineAuthScheme({
  name: "scheduler-secret",
  title: "Scheduler secret (Bearer)",
  description:
    "The deployment's `CRON_SECRET` environment variable (at least 16 characters), sent as `Authorization: Bearer <CRON_SECRET>`, which is what Vercel Cron sends. " +
    `Holds the API scopes ${SCHEDULER_SCOPES.map((scope) => `\`${scope.scope}\``).join(", ")} and no others. Refused while \`CRON_SECRET\` is unset.`,
  securityScheme: {
    type: "http",
    scheme: "bearer",
    description:
      "The deployment's CRON_SECRET, for schedulers running periodic work.",
  },
  challenge: 'Bearer realm="scheduler"',
});

/** The admin access-token schemes, in the order they are tried. */
const adminSchemes = [accessTokenBearerScheme, accessTokenCookieScheme] as const;

/**
 * Operations only an admin (SchemaVaults access token) may call, with a
 * token granted `scope`.
 */
export function adminAuth(scope: ScopeDefinition) {
  return requireAuth({
    schemes: adminSchemes,
    routeGuard: "admin",
    requiredScopes: [scope],
  });
}

/**
 * Operations that accept EITHER a mail-server API key or an admin access
 * token granted `scope`. The API key is tried first, so a `Bearer
 * svlts_mail_pk_...` header is never mistaken for a JWT. The route guard is
 * "authenticated" because an API key is not an admin; admin-only-ness of
 * the token path is enforced by the resolvers (see above) and stated in the
 * docs notes. Handlers learn which path authenticated the caller via
 * `apiKeyIdOf(ctx.auth)`.
 *
 * `scope` must be one API keys hold (MAIL_API_KEY_SCOPES), or no key could
 * ever call the operation: that mistake throws when the operation is
 * defined.
 */
export function apiKeyOrAdminAuth(scope: ScopeDefinition, notes: string) {
  if (!MAIL_API_KEY_SCOPES.some((held) => held.scope === scope.scope)) {
    throw new TypeError(
      `API keys do not hold the scope '${scope.scope}': an operation requiring it cannot accept them (see MAIL_API_KEY_SCOPES)!`,
    );
  }
  return requireAuth({
    schemes: [mailApiKeyScheme, ...adminSchemes] as const,
    routeGuard: "authenticated",
    requiredScopes: [scope],
    notes: `Access tokens must belong to an admin (other users get 403). ${notes}`,
  });
}

/**
 * Operations a scheduler (presenting the deployment's `CRON_SECRET`) may
 * call, and admins too with a token granted `scope`. The secret is tried
 * first; any other bearer credential falls through to the access-token
 * schemes. `scope` must be one the scheduler holds (SCHEDULER_SCOPES).
 */
export function schedulerOrAdminAuth(scope: ScopeDefinition, notes: string) {
  if (!SCHEDULER_SCOPES.some((held) => held.scope === scope.scope)) {
    throw new TypeError(
      `The scheduler does not hold the scope '${scope.scope}' (see SCHEDULER_SCOPES)!`,
    );
  }
  return requireAuth({
    schemes: [schedulerSecretScheme, ...adminSchemes] as const,
    routeGuard: "authenticated",
    requiredScopes: [scope],
    notes: `Access tokens must belong to an admin (other users get 403). ${notes}`,
  });
}
