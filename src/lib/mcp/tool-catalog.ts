// The MCP tools, as /admin/mcp lists them for people (client-safe), with the
// API scope each requires. The descriptions models read live with the tools
// (./*-tools.ts), which take their scope from here; a test keeps the two
// name lists equal. Every tool only reads except send_email, which sends an
// email once the user has approved it.

import type { ScopeDefinition } from "@schemavaults/auth-common/scopes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";

export interface McpToolSummary {
  name: string;
  summary: string;
  /**
   * The scope a token must carry to call the tool. Without it the call is
   * answered with an HTTP 403 `insufficient_scope` challenge naming it, so
   * the MCP client can ask the user for it (step-up authorization).
   */
  scope: ScopeDefinition;
}

export const MCP_TOOL_CATALOG: readonly McpToolSummary[] = [
  {
    name: "list_mailing_lists",
    summary:
      "Every mailing list, public and private, with how many active members and unsubscribed subscribers it has.",
    scope: mailServerApiScopes.mailingListsRead,
  },
  {
    name: "list_mailing_list_members",
    summary:
      "Who is in one list: its active members (who a send reaches), optionally with those who unsubscribed. Paged.",
    scope: mailServerApiScopes.subscribersRead,
  },
  {
    name: "find_subscriber_memberships",
    summary:
      "Which lists one email address is in, and whether it is still an active member of each.",
    scope: mailServerApiScopes.subscribersRead,
  },
  {
    name: "list_email_templates",
    summary:
      "Every email template, with what it is for, the props it takes and sample props.",
    scope: mailServerApiScopes.templatesRead,
  },
  {
    name: "render_email_template",
    summary:
      "Renders a template with the props you give (or its sample props) to the HTML and plain text an email would carry. Sends nothing.",
    scope: mailServerApiScopes.templatesRead,
  },
  {
    name: "list_test_emails",
    summary:
      "The emails captured by the test transport instead of being delivered, newest first: senders, recipients, subjects and attachments. Paged.",
    scope: mailServerApiScopes.testEmailsRead,
  },
  {
    name: "read_test_email",
    summary:
      "One captured test email in full: its HTML and plain text bodies and its attachments.",
    scope: mailServerApiScopes.testEmailsRead,
  },
  {
    name: "list_mail_transports",
    summary:
      "The mail transports, and which are configured, enabled and the default. Read-only: transports are changed in the admin console.",
    scope: mailServerApiScopes.transportsRead,
  },
  {
    name: "send_email",
    summary:
      "Sends an email (a template or text + HTML) to addresses or a mailing list. The agent must show the user the email and ask their permission first; clients that support it also have the user confirm it before anything is sent.",
    scope: mailServerApiScopes.send,
  },
];

/**
 * Every scope some MCP tool requires, each once, in catalogue order: what
 * the endpoint's 401 challenge tells an MCP client to ask for, so it signs
 * in with exactly what its tools need.
 */
export const MCP_TOOL_SCOPES: readonly ScopeDefinition[] = [
  ...new Map(MCP_TOOL_CATALOG.map((tool) => [tool.scope.scope, tool.scope])).values(),
];

/** The scope the named tool requires (throws for an unknown tool). */
export function mcpToolScope(name: string): ScopeDefinition {
  const tool = MCP_TOOL_CATALOG.find((candidate) => candidate.name === name);
  if (tool === undefined) {
    throw new TypeError(`MCP tool '${name}' is missing from MCP_TOOL_CATALOG!`);
  }
  return tool.scope;
}
