import "server-only";

import {
  requireScopes,
  type McpServer,
  type ServerContext,
  type ToolAnnotations,
} from "@modelcontextprotocol/server";
import { z } from "@/lib/zod-openapi";
import type {
  MailingListMembership,
  SubscriberMembership,
} from "@/lib/mail-db";
import type { IMailingListRegistry } from "@/lib/mail-db/IMailingListRegistry";
import type { MailingListDefinition } from "@/lib/mailing-list-definition";
import { mcpToolScope } from "./tool-catalog";

// Read-only MCP tools answering "who is in each mailing list". Membership is
// always the shared rule of mailing-list-membership.ts (subscribers minus
// unsubscribed addresses): exactly who a send to the list reaches.
//
// Each tool requires the API scope MCP_TOOL_CATALOG names for it
// (./tool-catalog.ts). A call whose token lacks it never reaches the tool:
// the SDK answers HTTP 403 with an `insufficient_scope` challenge naming the
// scope (`scopeChallenge`), so the MCP client can ask the user for it. The
// tools check it again themselves and fail closed (`scopeRefusal`).

/** The registry reads the tools need (a fake in tests). */
export type McpMailingListReader = Pick<
  IMailingListRegistry,
  | "listMailingLists"
  | "getMailingListMembership"
  | "listMailingListMemberships"
  | "listSubscriberMemberships"
>;

/** Runs `read` with a reader over one database handle. */
export type WithMailingListReader = <T>(
  read: (reader: McpMailingListReader) => Promise<T>,
) => Promise<T>;

/** Default and largest page of list_mailing_list_members. */
export const MEMBERS_PAGE_SIZE = { default: 100, max: 250 } as const;

const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const isoTimestamp = z
  .string()
  .describe("ISO 8601 timestamp (UTC).");

function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

const membershipStatus = z
  .enum(["active", "unsubscribed"])
  .describe(
    "`active`: a send to the list reaches the address. `unsubscribed`: the address unsubscribed, and sends to the list skip it.",
  );

// ---- list_mailing_lists ---------------------------------------------------

const mailingListSummary = z.object({
  mailing_list_id: z.string().describe("Pass to list_mailing_list_members."),
  name: z.string(),
  description: z.string(),
  public: z
    .boolean()
    .describe("Whether the list appears in the public mailing list directory."),
  created_at: isoTimestamp,
  member_count: z
    .number()
    .int()
    .describe("Active members: the addresses a send to the list reaches."),
  unsubscribed_count: z
    .number()
    .int()
    .describe("Subscribers who unsubscribed (sends skip them)."),
});

const listMailingListsOutput = z.object({
  mailing_lists: z.array(mailingListSummary),
});

// ---- list_mailing_list_members --------------------------------------------

const listMembersInput = z.object({
  mailing_list_id: z
    .string()
    .uuid()
    .describe("ID of the mailing list, from list_mailing_lists."),
  status: z
    .enum(["active", "unsubscribed", "all"])
    .default("active")
    .describe(
      "Which subscribers to list: `active` members (default; who a send to the list reaches), `unsubscribed` ones, or `all` (active first).",
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MEMBERS_PAGE_SIZE.max)
    .default(MEMBERS_PAGE_SIZE.default)
    .describe(
      `Page size (1–${MEMBERS_PAGE_SIZE.max}, default ${MEMBERS_PAGE_SIZE.default}).`,
    ),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe("How many subscribers to skip; pass the previous page's `next_offset`."),
});

const listedSubscriber = z.object({
  email: z.string(),
  status: membershipStatus,
  subscribed_at: isoTimestamp,
  unsubscribed_at: isoTimestamp
    .nullable()
    .describe("The latest unsubscribe; null for active members."),
});

const listMembersOutput = z.object({
  mailing_list: z.object({
    mailing_list_id: z.string(),
    name: z.string(),
    public: z.boolean(),
  }),
  status: z.enum(["active", "unsubscribed", "all"]),
  member_count: z.number().int().describe("Active members of the list."),
  unsubscribed_count: z
    .number()
    .int()
    .describe("Subscribers of the list who unsubscribed."),
  total: z
    .number()
    .int()
    .describe("How many subscribers match `status`, across all pages."),
  offset: z.number().int(),
  next_offset: z
    .number()
    .int()
    .nullable()
    .describe("Offset of the next page; null on the last page."),
  subscribers: z
    .array(listedSubscriber)
    .describe("Most recently subscribed first (active before unsubscribed for `all`)."),
});

// ---- find_subscriber_memberships ------------------------------------------

const findMembershipsInput = z.object({
  email: z
    .string()
    .trim()
    .min(1)
    .max(320)
    .describe("The email address to look up (exact match, case-insensitive)."),
});

const findMembershipsOutput = z.object({
  email: z.string(),
  active_list_count: z
    .number()
    .int()
    .describe("How many lists the address is an active member of."),
  memberships: z
    .array(
      z.object({
        mailing_list_id: z.string(),
        mailing_list_name: z.string(),
        public: z.boolean(),
        status: membershipStatus,
        subscribed_at: isoTimestamp,
        unsubscribed_at: isoTimestamp.nullable(),
      }),
    )
    .describe("Every list the address subscribed to, oldest subscription first."),
});

// ---- helpers ----------------------------------------------------------------

const NO_MEMBERS: MailingListMembership = { members: [], unsubscribed: [] };

/** A tool result carrying `output` as both structured and text content. */
function result<T extends Record<string, unknown>>(output: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(output) }],
    structuredContent: output,
  };
}

function toolError(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true as const,
  };
}

/** Runs a read, answering a generic tool error (and logging) on failure. */
async function readOrFail<T>(
  tool: string,
  withReader: WithMailingListReader,
  read: (reader: McpMailingListReader) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await withReader(read) };
  } catch (e: unknown) {
    console.error(`[mcp] ${tool} failed: `, e);
    return { ok: false };
  }
}

const READ_FAILED = toolError(
  "Failed to read mailing lists from the database. Try again later.",
);

/**
 * The scope gate of one tool: the SDK's `insufficient_scope` challenge, and
 * the tool's own check of the same scope.
 */
function toolScope(tool: string) {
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

// ---- registration -----------------------------------------------------------

/** Registers the mailing list membership tools on `server`. */
export function registerMailingListTools(
  server: McpServer,
  withReader: WithMailingListReader,
): void {
  const listsScope = toolScope("list_mailing_lists");
  server.registerTool(
    "list_mailing_lists",
    {
      title: "List mailing lists",
      description:
        "Lists every mailing list on this mail server, public and private, with how many people are in each. `member_count` counts active members (the addresses a send to the list reaches); `unsubscribed_count` counts subscribers who later unsubscribed. To see who is in a list, pass its `mailing_list_id` to list_mailing_list_members.",
      outputSchema: listMailingListsOutput,
      annotations: READ_ONLY,
      scopeChallenge: listsScope.scopeChallenge,
    },
    async (ctx) => {
      const refused = listsScope.scopeRefusal(ctx);
      if (refused) return refused;
      const read = await readOrFail(
        "list_mailing_lists",
        withReader,
        async (reader) =>
          await Promise.all([
            reader.listMailingLists("all"),
            reader.listMailingListMemberships(),
          ]),
      );
      if (!read.ok) return READ_FAILED;
      const [lists, memberships] = read.value;

      const mailing_lists = [...lists]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((list) => {
          const membership =
            memberships.get(list.mailing_list_id) ?? NO_MEMBERS;
          return {
            mailing_list_id: list.mailing_list_id,
            name: list.name,
            description: list.description,
            public: list.public,
            created_at: toIso(list.created_at),
            member_count: membership.members.length,
            unsubscribed_count: membership.unsubscribed.length,
          };
        });
      return result({ mailing_lists });
    },
  );

  const membersScope = toolScope("list_mailing_list_members");
  server.registerTool(
    "list_mailing_list_members",
    {
      title: "List a mailing list's members",
      description:
        "Lists who is in a mailing list: by default its active members, the email addresses a send to the list reaches, most recently subscribed first. Set `status` to `unsubscribed` or `all` to include people who unsubscribed. Results are paged: when `next_offset` is not null, call again with `offset` set to it. Results contain subscribers' email addresses (personal data).",
      inputSchema: listMembersInput,
      outputSchema: listMembersOutput,
      annotations: READ_ONLY,
      scopeChallenge: membersScope.scopeChallenge,
    },
    async ({ mailing_list_id, status, limit, offset }, ctx) => {
      const refused = membersScope.scopeRefusal(ctx);
      if (refused) return refused;
      const read = await readOrFail(
        "list_mailing_list_members",
        withReader,
        async (reader) =>
          await Promise.all([
            reader.listMailingLists("all"),
            reader.getMailingListMembership(mailing_list_id),
          ]),
      );
      if (!read.ok) return READ_FAILED;
      const [lists, membership] = read.value;

      const list: MailingListDefinition | undefined = lists.find(
        (candidate) => candidate.mailing_list_id === mailing_list_id,
      );
      if (list === undefined) {
        return toolError(
          `No mailing list has the ID '${mailing_list_id}'. Call list_mailing_lists for the IDs of existing lists.`,
        );
      }

      const active = membership.members.map((member) => ({
        email: member.email,
        status: "active" as const,
        subscribed_at: toIso(member.subscribe_time),
        unsubscribed_at: null,
      }));
      const unsubscribed = membership.unsubscribed.map((subscriber) => ({
        email: subscriber.email,
        status: "unsubscribed" as const,
        subscribed_at: toIso(subscriber.subscribe_time),
        unsubscribed_at: toIso(subscriber.unsubscribe_time),
      }));
      const matching =
        status === "active"
          ? active
          : status === "unsubscribed"
            ? unsubscribed
            : [...active, ...unsubscribed];

      const page = matching.slice(offset, offset + limit);
      const end = offset + page.length;
      return result({
        mailing_list: {
          mailing_list_id: list.mailing_list_id,
          name: list.name,
          public: list.public,
        },
        status,
        member_count: active.length,
        unsubscribed_count: unsubscribed.length,
        total: matching.length,
        offset,
        next_offset: end < matching.length ? end : null,
        subscribers: page,
      });
    },
  );

  const membershipsScope = toolScope("find_subscriber_memberships");
  server.registerTool(
    "find_subscriber_memberships",
    {
      title: "Find an address's mailing lists",
      description:
        "Finds which mailing lists an email address is in (exact address, case-insensitive): every list it subscribed to, and whether it is still an active member or unsubscribed. Returns an empty `memberships` list for an address that never subscribed to any list.",
      inputSchema: findMembershipsInput,
      outputSchema: findMembershipsOutput,
      annotations: READ_ONLY,
      scopeChallenge: membershipsScope.scopeChallenge,
    },
    async ({ email }, ctx) => {
      const refused = membershipsScope.scopeRefusal(ctx);
      if (refused) return refused;
      const read = await readOrFail(
        "find_subscriber_memberships",
        withReader,
        async (reader) =>
          await Promise.all([
            reader.listMailingLists("all"),
            reader.listSubscriberMemberships(email),
          ]),
      );
      if (!read.ok) return READ_FAILED;
      const [lists, found] = read.value;

      const listsById = new Map(
        lists.map((list) => [list.mailing_list_id, list] as const),
      );
      const memberships = found.flatMap((membership: SubscriberMembership) => {
        const list = listsById.get(membership.mailing_list_id);
        // Subscribers cascade with their list, so a miss is a list deleted
        // between the two reads.
        if (list === undefined) return [];
        return [
          {
            mailing_list_id: membership.mailing_list_id,
            mailing_list_name: list.name,
            public: list.public,
            status: membership.status,
            subscribed_at: toIso(membership.subscribe_time),
            unsubscribed_at:
              membership.unsubscribe_time === null
                ? null
                : toIso(membership.unsubscribe_time),
          },
        ];
      });

      return result({
        email,
        active_list_count: memberships.filter((m) => m.status === "active")
          .length,
        memberships,
      });
    },
  );
}
