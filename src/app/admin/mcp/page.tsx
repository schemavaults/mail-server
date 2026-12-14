import "server-only";

import type { ReactElement } from "react";
import { connection } from "next/server";
import { getSchemaVaultsAuthServerUrl } from "@schemavaults/auth-server-sdk";
import { withAdminServerComponentRouteGuard } from "@/lib/withAdminRouteGuard";
import { getBrandConfig } from "@/lib/branding";
import { getAppId } from "@/lib/getAppId";
import { getMcpConnectionInfo } from "@/lib/mcp/endpoint";
import McpClientView from "./mcp-client-view";

/** A name for the MCP server in an agent's config, e.g. "acme-mail". */
function suggestedServerName(brandName: string): string {
  const slug = brandName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? `${slug}-mail` : "mail";
}

/**
 * How admins connect their AI agents (Claude Code, claude.ai connectors, ...)
 * to the MCP endpoint, with this deployment's URL filled in, and whether
 * OAuth discovery is set up. The operator's side is in docs/mcp.md.
 */
export default async function AdminMcpPage(): Promise<ReactElement> {
  await connection();

  return await withAdminServerComponentRouteGuard(
    async function AdminMcpServerComponent(): Promise<ReactElement> {
      const brandName = getBrandConfig().name;
      const { mcpUrl, discovery } = getMcpConnectionInfo();

      let authServerUrl: string | null = null;
      try {
        authServerUrl = getSchemaVaultsAuthServerUrl();
      } catch (e: unknown) {
        console.error("Failed to resolve the auth server URL: ", e);
      }

      return (
        <McpClientView
          mcpUrl={mcpUrl}
          discovery={discovery}
          serverName={suggestedServerName(brandName)}
          connectorName={`${brandName} Mail`}
          apiServerId={getAppId()}
          authServerUrl={authServerUrl}
        />
      );
    },
    { next_href: "/admin/mcp" },
  );
}
