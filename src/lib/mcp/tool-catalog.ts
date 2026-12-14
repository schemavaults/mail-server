// The MCP tools, as /admin/mcp lists them for people (client-safe). The
// descriptions models read live with the tools (./mailing-list-tools.ts); a
// test keeps the two name lists equal.

export interface McpToolSummary {
  name: string;
  summary: string;
}

export const MCP_TOOL_CATALOG: readonly McpToolSummary[] = [
  {
    name: "list_mailing_lists",
    summary:
      "Every mailing list, public and private, with how many active members and unsubscribed subscribers it has.",
  },
  {
    name: "list_mailing_list_members",
    summary:
      "Who is in one list: its active members (who a send reaches), optionally with those who unsubscribed. Paged.",
  },
  {
    name: "find_subscriber_memberships",
    summary:
      "Which lists one email address is in, and whether it is still an active member of each.",
  },
];
