import { describe, expect, it } from "bun:test";
import path from "node:path";
import {
  apiScopeManifestSchema,
  isOidcReservedScope,
  syncApiServerScopesRequestSchema,
} from "@schemavaults/auth-common";
import { formatScope, scopeValues } from "@schemavaults/auth-common/scopes";
import type { AnyOperationDefinition } from "@schemavaults/openapi-operations";
import {
  MAIL_API_KEY_SCOPES,
  MAIL_SERVER_API_SCOPE_LIST,
  MAIL_SERVER_SIGN_IN_SCOPE,
} from "../mail-server-api-scopes";
import { MAIL_SERVER_OPERATIONS } from "../api/operations";
import {
  accessTokenBearerScheme,
  accessTokenCookieScheme,
  mailApiKeyScheme,
} from "../api/auth-schemes";
import { MCP_TOOL_CATALOG } from "../mcp/tool-catalog";

// The scope manifest CI syncs to the auth server (api-scopes.json) must
// define every scope the code requires, or no token could be granted it.

const MANIFEST_PATH = path.resolve(import.meta.dir, "../../../api-scopes.json");
const manifestJson: unknown = await Bun.file(MANIFEST_PATH).json();
const manifest = syncApiServerScopesRequestSchema.parse(manifestJson);

const catalogue = new Set(scopeValues(MAIL_SERVER_API_SCOPE_LIST));
const accessTokenSchemes = new Set<string>([
  accessTokenBearerScheme.name,
  accessTokenCookieScheme.name,
]);

function label(operation: AnyOperationDefinition): string {
  return `${operation.method.toUpperCase()} ${operation.path}`;
}

describe("api-scopes.json", () => {
  it("is a valid manifest naming the SchemaVaults auth server's JSON Schema", () => {
    expect(apiScopeManifestSchema.safeParse(manifestJson).success).toBe(true);
    expect(manifest.$schema).toBe(
      "https://auth.schemavaults.com/json-schema/api-server-scopes.json",
    );
  });

  it("defines exactly the scope catalogue, in order and with its descriptions", () => {
    // On failure, copy the expected entries into api-scopes.json (keeping
    // each entry's allow_dynamic_clients).
    expect(
      manifest.scopes.map(({ scope, description }) => ({ scope, description })),
    ).toEqual(
      MAIL_SERVER_API_SCOPE_LIST.map(({ scope, description }) => ({
        scope,
        description,
      })),
    );
  });

  it("decides allow_dynamic_clients for every scope", () => {
    // Explicit, so the sync keeps the auth server on the reviewed choice.
    for (const entry of manifest.scopes) {
      expect(typeof entry.allow_dynamic_clients, entry.scope).toBe("boolean");
    }
  });

  it("lets dynamically registered clients have every scope an MCP tool requires", () => {
    // MCP clients register dynamically (RFC 7591); without this a tool could
    // never be called from one.
    const dynamic = new Set(
      manifest.scopes
        .filter((entry) => entry.allow_dynamic_clients === true)
        .map((entry) => entry.scope),
    );
    for (const tool of MCP_TOOL_CATALOG) {
      expect(dynamic.has(tool.scope.scope), tool.name).toBe(true);
    }
  });

  it("lets dynamically registered clients have only the MCP tools' scopes", () => {
    // Every tool but send_email only reads, so the one change a dynamic
    // client can be granted is sending mail (`mail:send`, which send_email
    // only uses after the user approved the email); never a scope that
    // changes the server's lists, keys, transports or settings.
    const dynamic = manifest.scopes
      .filter((entry) => entry.allow_dynamic_clients === true)
      .map((entry) => entry.scope)
      .sort();
    expect(dynamic).toEqual(
      [...new Set(MCP_TOOL_CATALOG.map((tool) => tool.scope.scope))].sort(),
    );
    expect(dynamic).toEqual([
      "mail:mailing-lists.read",
      "mail:send",
      "mail:subscribers.read",
      "mail:templates.read",
      "mail:test-emails.read",
      "mail:transports.read",
    ]);
  });
});

describe("the scope catalogue", () => {
  it("holds API scopes only, never OpenID Connect names", () => {
    for (const scope of catalogue) {
      expect(isOidcReservedScope(scope), scope).toBe(false);
    }
  });

  it("fits a sign-in's scope in what the auth server accepts", () => {
    // The auth server caps a `scope` (and a token's scope claim) at 1024
    // characters, and the refresh token must still fit a 4 KB cookie.
    expect(formatScope(MAIL_SERVER_SIGN_IN_SCOPE).length).toBeLessThanOrEqual(
      1024,
    );
  });

  it("is asked for, whole, at the mail server's own sign-in", () => {
    const signIn = new Set(scopeValues(MAIL_SERVER_SIGN_IN_SCOPE));
    for (const scope of catalogue) expect(signIn.has(scope), scope).toBe(true);
    expect(signIn.has("openid")).toBe(true);
  });

  it("gives API keys only scopes from the catalogue", () => {
    for (const scope of scopeValues(MAIL_API_KEY_SCOPES)) {
      expect(catalogue.has(scope), scope).toBe(true);
    }
  });
});

describe("every signed-in action requires a scope", () => {
  it("each operation accepting an access token requires one catalogue scope", () => {
    const unscoped: string[] = [];
    for (const operation of MAIL_SERVER_OPERATIONS) {
      if (operation.auth.type !== "required") continue;
      const required = scopeValues(operation.auth.requiredScopes);
      if (required.length === 0) {
        unscoped.push(label(operation));
        continue;
      }
      for (const scope of required) {
        expect(catalogue.has(scope), `${label(operation)}: ${scope}`).toBe(true);
      }
      // API keys hold a fixed set: an operation taking them must require
      // only scopes from it, or keys could never call it.
      if (operation.auth.schemes.some((s) => s.name === mailApiKeyScheme.name)) {
        const held = new Set(scopeValues(MAIL_API_KEY_SCOPES));
        for (const scope of required) {
          expect(held.has(scope), `${label(operation)}: ${scope}`).toBe(true);
        }
      }
    }
    expect(unscoped).toEqual([]);
  });

  it("every authenticated operation accepts the access token", () => {
    // So the check above covers every signed-in action: an operation that
    // authenticates otherwise would need its own scope rule.
    for (const operation of MAIL_SERVER_OPERATIONS) {
      if (operation.auth.type !== "required") continue;
      expect(
        operation.auth.schemes.some((s) => accessTokenSchemes.has(s.name)),
        label(operation),
      ).toBe(true);
    }
  });

  it("each MCP tool requires a catalogue scope", () => {
    for (const tool of MCP_TOOL_CATALOG) {
      expect(catalogue.has(tool.scope.scope), tool.name).toBe(true);
    }
  });
});
