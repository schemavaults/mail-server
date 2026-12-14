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
import { MailingListRegistry, TestEmailsRegistry } from "@/lib/mail-db";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import { loadTransportStatuses } from "@/app/api/admin/transports/load-transport-statuses";
import { dispatchPreparedSend, prepareSend } from "@/lib/send-request";
import type { MailServerUser } from "@/lib/api/define-operation";
import { authenticateMcpRequest, mcpAllowedOriginHostnames } from "./auth";
import {
  registerMailingListTools,
  type WithMailingListReader,
} from "./mailing-list-tools";
import { registerTemplateTools } from "./template-tools";
import {
  registerTestEmailTools,
  type WithTestEmailReader,
} from "./test-email-tools";
import {
  registerTransportTools,
  type LoadTransportStatuses,
} from "./transport-tools";
import {
  registerSendEmailTools,
  type McpEmailSender,
} from "./send-email-tools";

/** Where the tools read their data and send email (the database and transports; fakes in tests). */
export interface McpToolDataSources {
  withMailingListReader: WithMailingListReader;
  withTestEmailReader: WithTestEmailReader;
  loadTransportStatuses: LoadTransportStatuses;
  emailSender: McpEmailSender;
}

/** A fresh MCP server instance with every tool registered. */
export function createMailServerMcpServer(
  sources: McpToolDataSources,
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
        `The ${brandName} mail server: read its mailing lists, email templates, captured test emails and mail transports, and send email. send_email is the only tool that changes anything: before every send, show the user the complete email and ask for their explicit permission, and never send without it. ` +
        "Mailing lists: a list's members are its subscribers minus those who unsubscribed, exactly the addresses a send to the list reaches. Start with list_mailing_lists; list_mailing_list_members shows who is in one list, and find_subscriber_memberships shows which lists one address is in. " +
        "Templates: list_email_templates describes each template and its props; render_email_template renders one to the HTML and text an email would carry. " +
        "Test emails: emails sent through the test-database transport are stored instead of delivered; list_test_emails pages through them and read_test_email shows one in full. " +
        "list_mail_transports shows which transports are configured, enabled and the default. " +
        "Sending: render a template with render_email_template and check a mailing list's members with list_mailing_list_members, so the user sees what they approve; send_email then sends it (clients that support elicitation are also asked to have the user confirm it). " +
        "Results can contain email addresses and message content, which are personal data: use them only for the task at hand.",
    },
  );
  registerMailingListTools(server, sources.withMailingListReader);
  registerTemplateTools(server);
  registerTestEmailTools(server, sources.withTestEmailReader);
  registerTransportTools(server, sources.loadTransportStatuses);
  registerSendEmailTools(
    server,
    sources.emailSender,
    sources.withMailingListReader,
  );
  return server;
}

/** The tools' data sources over the database, a handle opened per read. */
const databaseDataSources: McpToolDataSources = {
  withMailingListReader: async (read) => {
    await using dbh = ServerlessDatabase.getAsyncResource();
    return await read(new MailingListRegistry(dbh));
  },
  withTestEmailReader: async (read) => {
    await using dbh = ServerlessDatabase.getAsyncResource();
    return await read(new TestEmailsRegistry(dbh));
  },
  loadTransportStatuses: async () => {
    await using dbh = ServerlessDatabase.getAsyncResource();
    return await loadTransportStatuses(dbh);
  },
  // Sends as an administrator (the MCP caller always is one): no API-key
  // scopes, the send log records no API key, exactly like an admin's
  // POST /api/send.
  emailSender: {
    prepare: (body) => prepareSend(body, { apiKeyId: null }),
    send: (prepared, { uid, clientId }) =>
      dispatchPreparedSend(prepared, {
        logSource: `mcp:send_email uid=${uid ?? "unknown"} client=${clientId}`,
      }),
  },
};

/**
 * The MCP endpoint: Streamable HTTP, stateless (a fresh server instance per
 * request, so it runs on serverless hosts), serving both the 2026-07-28
 * protocol and 2025-era clients. Every request must first pass Origin
 * validation and authenticate as an admin (./auth.ts); the MCP SDK never
 * sees an unauthenticated one.
 *
 * The options exist for tests: the data sources and credential resolvers
 * default to the real ones.
 */
export function createMcpApp(
  options: Partial<McpToolDataSources> & {
    authResolvers?: AuthResolvers<MailServerUser, undefined>;
  } = {},
): Hono {
  const sources: McpToolDataSources = {
    withMailingListReader:
      options.withMailingListReader ?? databaseDataSources.withMailingListReader,
    withTestEmailReader:
      options.withTestEmailReader ?? databaseDataSources.withTestEmailReader,
    loadTransportStatuses:
      options.loadTransportStatuses ?? databaseDataSources.loadTransportStatuses,
    emailSender: options.emailSender ?? databaseDataSources.emailSender,
  };
  const handler = createMcpHandler(
    () => createMailServerMcpServer(sources),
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
