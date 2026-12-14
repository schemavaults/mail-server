import "server-only";

import {
  grantedScopes,
  isOperationError,
  OperationError,
  OPERATION_ERROR_CODES,
  requireAuth,
  resolveAuth,
  type AuthPrincipal,
  type AuthResolvers,
  type HonoContext,
} from "@schemavaults/openapi-operations";
import {
  getSchemaVaultsResourceUrl,
  oauthProtectedResourceMetadataUrl,
} from "@schemavaults/auth-server-sdk/oauth-protected-resource";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { formatScope } from "@schemavaults/auth-common/scopes";
import { accessTokenBearerScheme } from "@/lib/api/auth-schemes";
import { mailServerAuthResolvers } from "@/lib/api/auth-resolvers";
import { extractBearerToken } from "@/lib/api-keys/extractBearerToken";
import type { MailServerUser } from "@/lib/api/define-operation";
import { MCP_TOOL_SCOPES } from "./tool-catalog";

// Who may use the MCP server: an admin, with an access token sent as
// `Authorization: Bearer <token>`, verified exactly like the REST API's
// (./../api/auth-resolvers.ts): signature, audience (the API server ID or
// SCHEMAVAULTS_RESOURCE_URL, which is the audience MCP clients' tokens carry),
// revocation through the auth server, and the admin flag.
//
// Deliberately narrower than the REST API:
// - no access-token COOKIE: an MCP endpoint must not act on ambient browser
//   credentials (a cross-site form POST would carry them);
// - no mail-server API key: keys only send mail, within their scopes, and
//   the MCP tools expose subscribers' addresses, which only admins may read.
//
// Each tool also requires an API scope (./tool-catalog.ts), enforced per call
// (./mailing-list-tools.ts); connecting and listing the tools need none, so a
// client can learn what to ask for. A 401 names the tools' scopes, which is
// what MCP clients then request at sign-in.

/** The MCP endpoint's auth requirement: an admin's bearer access token. */
export const mcpAuth = requireAuth({
  schemes: [accessTokenBearerScheme] as const,
  routeGuard: "admin",
});

/** SCHEMAVAULTS_RESOURCE_URL, or null while it is unset (or invalid). */
function resourceUrl(): string | null {
  try {
    return getSchemaVaultsResourceUrl();
  } catch (e: unknown) {
    console.error("[mcp] SCHEMAVAULTS_RESOURCE_URL is invalid: ", e);
    return null;
  }
}

/**
 * The RFC 9728 metadata URL MCP clients start OAuth discovery from, or null
 * while SCHEMAVAULTS_RESOURCE_URL is unset (then /.well-known/
 * oauth-protected-resource answers 404 and OAuth clients cannot connect).
 */
export function mcpResourceMetadataUrl(): string | null {
  const url = resourceUrl();
  return url === null ? null : oauthProtectedResourceMetadataUrl(url);
}

/**
 * Hostnames a browser `Origin` may name (DNS rebinding protection, which the
 * MCP spec requires): this server's own, as requested and as its resource
 * URL. MCP clients are not browsers and send no Origin, which always passes.
 */
export function mcpAllowedOriginHostnames(request: Request): string[] {
  const hostnames = new Set([new URL(request.url).hostname]);
  const url = resourceUrl();
  if (url !== null) hostnames.add(new URL(url).hostname);
  return [...hostnames];
}

/** The scopes an MCP client should ask for: every tool's, space-delimited. */
export const MCP_CHALLENGE_SCOPE: string = formatScope(MCP_TOOL_SCOPES);

/**
 * Completes a 401's Bearer challenge for MCP clients: `scope` (RFC 6750
 * §3), the scopes the tools require, which MCP clients request at sign-in,
 * and `resource_metadata` (RFC 9728 §5.1), where an MCP client that was
 * refused starts OAuth discovery.
 */
export function withMcpChallengeParameters(
  challenge: string | undefined,
  metadataUrl: string | null,
): string {
  const base = challenge?.startsWith("Bearer")
    ? challenge
    : (accessTokenBearerScheme.challenge ?? "Bearer");
  const parameters = [`scope="${MCP_CHALLENGE_SCOPE}"`];
  if (metadataUrl !== null) {
    parameters.push(`resource_metadata="${metadataUrl}"`);
  }
  // A bare "Bearer" takes its first parameter after a space, not a comma.
  return base.trim() === "Bearer"
    ? `Bearer ${parameters.join(", ")}`
    : `${base}, ${parameters.join(", ")}`;
}

/** The OperationError envelope, as the REST API answers it. */
function errorResponse(error: OperationError): Response {
  const headers = new Headers(error.headers);
  if (error.status === 401) {
    headers.set(
      "WWW-Authenticate",
      withMcpChallengeParameters(
        headers.get("WWW-Authenticate") ?? undefined,
        mcpResourceMetadataUrl(),
      ),
    );
  }
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(error.body), {
    status: error.status,
    headers,
  });
}

/** The MCP SDK's view of a verified admin's access token. */
function toAuthInfo(
  token: string,
  principal: AuthPrincipal<MailServerUser>,
): AuthInfo {
  const resourceMetadataUrl = mcpResourceMetadataUrl();
  return {
    token,
    clientId: principal.clientId ?? "unknown",
    scopes: grantedScopes(principal),
    ...(resourceMetadataUrl === null ? {} : { resourceMetadataUrl }),
    extra: {
      uid: principal.user?.uid ?? null,
      actor: principal.actor?.sub ?? null,
    },
  };
}

export type McpAuthResult =
  | { ok: true; authInfo: AuthInfo; principal: AuthPrincipal<MailServerUser> }
  | { ok: false; response: Response };

/**
 * Authenticates an MCP request. Refusals are the REST API's error envelope:
 * 401 (no, invalid or revoked token; with `resource_metadata`), 403 (not an
 * admin, or a disabled account) or 500 (token verification unavailable).
 */
export async function authenticateMcpRequest(
  c: HonoContext,
  resolvers: AuthResolvers<MailServerUser, undefined> = mailServerAuthResolvers,
): Promise<McpAuthResult> {
  try {
    const principal = await resolveAuth(c, mcpAuth, resolvers);
    const token = extractBearerToken(c.req.raw);
    if (principal === null || token === null) {
      throw new OperationError(401, {
        error: OPERATION_ERROR_CODES.unauthorized,
        message: "Authentication required",
      });
    }
    return { ok: true, principal, authInfo: toAuthInfo(token, principal) };
  } catch (e: unknown) {
    if (isOperationError(e)) {
      return { ok: false, response: errorResponse(e) };
    }
    console.error("[mcp] Failed to authenticate request: ", e);
    return {
      ok: false,
      response: errorResponse(
        new OperationError(500, {
          error: OPERATION_ERROR_CODES.internal,
          message: "Internal Server Error",
        }),
      ),
    };
  }
}
