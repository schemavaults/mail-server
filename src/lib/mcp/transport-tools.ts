import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "@/lib/zod-openapi";
import type { TransportStatus } from "@/app/api/admin/transports/transport-status-schema";
import {
  READ_ONLY,
  result,
  runOrFail,
  toolError,
  toolScope,
} from "./tool-helpers";

// A read-only MCP tool over the mail transports (the same data as
// GET /api/admin/transports). Changing a transport stays an admin console
// action: there is deliberately no tool for it. Requires
// `mail:transports.read` (./tool-catalog.ts).

/** Loads the transports' statuses (a fake in tests). */
export type LoadTransportStatuses = () => Promise<readonly TransportStatus[]>;

const listTransportsOutput = z.object({
  default_transport: z
    .string()
    .nullable()
    .describe(
      "The transport a send uses when it names none (MAIL_TRANSPORT); null if none is the default.",
    ),
  transports: z.array(
    z.object({
      transport_id: z
        .string()
        .describe("Also the `transport` a send can name to use it."),
      configured: z
        .boolean()
        .describe("Whether this deployment has the transport's settings, so it can send."),
      is_default: z.boolean(),
      enabled: z
        .boolean()
        .describe(
          "Whether an admin left the transport enabled; a disabled transport refuses sends even when configured. Only the test-database transport can be disabled.",
        ),
    }),
  ),
});

/** Registers the mail transport tool on `server`. */
export function registerTransportTools(
  server: McpServer,
  loadTransportStatuses: LoadTransportStatuses,
): void {
  const listScope = toolScope("list_mail_transports");
  server.registerTool(
    "list_mail_transports",
    {
      title: "List mail transports",
      description:
        "Lists the transports this mail server can deliver email through (`resend`, `smtp`, and the fake-send `test-database-transport`, which stores emails for list_test_emails instead of delivering them): whether each is configured on this deployment, enabled, and the default. Read-only: credentials are never shown, and transports are changed in the admin console.",
      outputSchema: listTransportsOutput,
      annotations: READ_ONLY,
      scopeChallenge: listScope.scopeChallenge,
    },
    async (ctx) => {
      const refused = listScope.scopeRefusal(ctx);
      if (refused) return refused;
      const loaded = await runOrFail("list_mail_transports", () =>
        loadTransportStatuses(),
      );
      if (!loaded.ok) {
        return toolError("Failed to read the mail transports. Try again later.");
      }
      const transports = loaded.value.map((transport) => ({
        transport_id: transport.id,
        configured: transport.configured,
        is_default: transport.is_default,
        enabled: transport.enabled,
      }));
      return result({
        default_transport:
          transports.find((transport) => transport.is_default)?.transport_id ??
          null,
        transports,
      });
    },
  );
}
