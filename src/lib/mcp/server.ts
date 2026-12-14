import "server-only";

import {
  createMcpHandler,
  McpServer,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import type { AuthResolvers } from "@schemavaults/openapi-operations";
import { Hono } from "hono";
import packageJson from "../../../package.json";
import { getBrandConfig } from "@/lib/branding";
import { MailingListRegistry } from "@/lib/mail-db";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import type { MailServerUser } from "@/lib/api/define-operation";
import { authenticateMcpRequest, mcpAllowedOriginHostnames } from "./auth";
import {
  registerMailingListTools,
  type WithMailingListReader,
} from "./mailing-list-tools";

/** A fresh MCP server instance with every tool registered. */
export function createMailServerMcpServer(
  withReader: WithMailingListReader,
): McpServer {
  const brandName = getBrandConfig().name;
  const server = new McpServer(
    {
      name: "mail-server",
      title: `${brandName} Mail Server`,
      version: packageJson.version,
    },
    {
      instructions:
        `Read-only access to the mailing lists of the ${brandName} mail server. ` +
        "A mailing list's members are its subscribers minus those who unsubscribed: exactly the addresses a send to the list reaches. " +
        "Start with list_mailing_lists; list_mailing_list_members shows who is in one list, and find_subscriber_memberships shows which lists one address is in. " +
        "Results contain subscribers' email addresses, which are personal data: use them only for the task at hand.",
    },
  );
  registerMailingListTools(server, withReader);
  return server;
}

/** Reads through a database handle opened for the one read. */
const withDatabaseReader: WithMailingListReader = async (read) => {
  await using dbh = ServerlessDatabase.getAsyncResource();
  return await read(new MailingListRegistry(dbh));
};

/**
 * The MCP endpoint: Streamable HTTP, stateless (a fresh server instance per
 * request, so it runs on serverless hosts), serving both the 2026-07-28
 * protocol and 2025-era clients. Every request must first pass Origin
 * validation and authenticate as an admin (./auth.ts); the MCP SDK never
 * sees an unauthenticated one.
 *
 * The options exist for tests: the database reads and credential resolvers
 * default to the real ones.
 */
export function createMcpApp(
  options: {
    withReader?: WithMailingListReader;
    authResolvers?: AuthResolvers<MailServerUser, undefined>;
  } = {},
): Hono {
  const withReader = options.withReader ?? withDatabaseReader;
  const handler = createMcpHandler(
    () => createMailServerMcpServer(withReader),
    {
      // Reporting only: rejected requests (e.g. an unsupported protocol
      // version) are already answered to the client.
      onerror: (error) => console.warn("[mcp] ", error),
    },
  );

  const app = new Hono();
  app.all("*", async (c) => {
    const rejected = originValidationResponse(
      c.req.raw,
      mcpAllowedOriginHostnames(c.req.raw),
    );
    if (rejected) return rejected;

    const auth = await authenticateMcpRequest(c, options.authResolvers);
    if (!auth.ok) return auth.response;
    return await handler.fetch(c.req.raw, { authInfo: auth.authInfo });
  });
  return app;
}
