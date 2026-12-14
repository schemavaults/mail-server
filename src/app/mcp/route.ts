import "server-only";

import { toNextRouteHandlers } from "@schemavaults/openapi-operations";
import { createMcpApp } from "@/lib/mcp/server";

// /mcp — the mail server's MCP (Model Context Protocol) endpoint, for admins'
// AI agents (Claude Code, claude.ai connectors, ...). Streamable HTTP; every
// request needs an admin's bearer access token, which MCP clients obtain
// through OAuth starting from /.well-known/oauth-protected-resource (so
// SCHEMAVAULTS_RESOURCE_URL must be set). Not an operation, so it lives
// outside /api and the OpenAPI catalogue. Setup guide: docs/mcp.md.
export const { GET, POST, DELETE } = toNextRouteHandlers(createMcpApp(), [
  "get",
  "post",
  "delete",
]);

export const dynamic = "force-dynamic";
