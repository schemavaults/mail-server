import "server-only";

import {
  getSchemaVaultsResourceUrl,
  oauthProtectedResourceMetadataUrl,
} from "@schemavaults/auth-server-sdk/oauth-protected-resource";
import { getMailServerBaseUrl } from "@/lib/mail-server-base-url";

/** Where the MCP server is served (src/app/mcp/route.ts). */
export const MCP_ENDPOINT_PATH = "/mcp";

/**
 * Whether MCP clients can discover how to sign in: they need the RFC 9728
 * metadata, which is only published while SCHEMAVAULTS_RESOURCE_URL is set.
 */
export type McpDiscoveryStatus =
  | { status: "ready"; resourceUrl: string; metadataUrl: string }
  | { status: "missing" }
  | { status: "invalid"; message: string };

export interface McpConnectionInfo {
  /** The URL to give MCP clients. */
  mcpUrl: string;
  discovery: McpDiscoveryStatus;
}

/**
 * The MCP endpoint's public URL (on the resource URL's origin, else HOST's)
 * and whether OAuth discovery is set up, for /admin/mcp.
 */
export function getMcpConnectionInfo(): McpConnectionInfo {
  let discovery: McpDiscoveryStatus;
  try {
    const resourceUrl = getSchemaVaultsResourceUrl();
    discovery =
      resourceUrl === null
        ? { status: "missing" }
        : {
            status: "ready",
            resourceUrl,
            metadataUrl: oauthProtectedResourceMetadataUrl(resourceUrl),
          };
  } catch (e: unknown) {
    discovery = {
      status: "invalid",
      message: e instanceof Error ? e.message : String(e),
    };
  }

  const origin =
    discovery.status === "ready"
      ? new URL(discovery.resourceUrl).origin
      : getMailServerBaseUrl();
  return { mcpUrl: `${origin}${MCP_ENDPOINT_PATH}`, discovery };
}
