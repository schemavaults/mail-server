import "server-only";

import {
  requireScopes,
  type ServerContext,
  type ToolAnnotations,
} from "@modelcontextprotocol/server";
import { z } from "@/lib/zod-openapi";
import { mcpToolScope } from "./tool-catalog";

// Building blocks shared by the MCP tool modules (./*-tools.ts).

/** Every tool of this server only reads. */
export const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export const isoTimestamp = z.string().describe("ISO 8601 timestamp (UTC).");

/** Epoch milliseconds as an ISO 8601 timestamp. */
export function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

/** A tool result carrying `output` as both structured and text content. */
export function result<T extends Record<string, unknown>>(output: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(output) }],
    structuredContent: output,
  };
}

/** A tool error the model reads (never a raw exception message). */
export function toolError(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true as const,
  };
}

/**
 * Runs a read, logging and reporting failure instead of throwing, so the
 * tool can answer a generic error rather than the exception's message.
 */
export async function runOrFail<T>(
  tool: string,
  run: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await run() };
  } catch (e: unknown) {
    console.error(`[mcp] ${tool} failed: `, e);
    return { ok: false };
  }
}

/**
 * The scope gate of one tool, from MCP_TOOL_CATALOG (./tool-catalog.ts): the
 * SDK's `insufficient_scope` challenge (`scopeChallenge`: a call whose token
 * lacks the scope never reaches the tool, it is answered HTTP 403 naming the
 * scope, so the MCP client can ask the user for it), and the tool's own
 * check of the same scope (`scopeRefusal`, failing closed).
 */
export function toolScope(tool: string) {
  const { scope } = mcpToolScope(tool);
  return {
    scopeChallenge: requireScopes(scope),
    /** A tool error when the call's token lacks the scope, else null. */
    scopeRefusal: (ctx: ServerContext) =>
      ctx.http?.authInfo?.scopes.includes(scope) === true
        ? null
        : toolError(
            `This tool requires the '${scope}' scope, which your access token was not granted. Sign in again and grant it.`,
          ),
  };
}
