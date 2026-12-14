import "server-only";

import { createHash } from "node:crypto";
import {
  CLIENT_CAPABILITIES_META_KEY,
  inputRequired,
  inputResponse,
  type ClientCapabilities,
  type InputRequiredResult,
  type ServerContext,
} from "@modelcontextprotocol/server";
import type { PreparedSend } from "@/lib/send-request";

// The send_email tool's confirmation step: before anything is sent, the
// server asks the USER (not the model) to approve the exact email, through
// the MCP client's own confirmation UI (form elicitation, protocol revision
// 2026-07-28's multi-round-trip `input_required` result). The client shows
// the summary built here, collects the answer and calls the tool again with
// it; only an acceptance of the summary of THIS email sends it.
//
// Clients that cannot elicit (2025-era clients, served statelessly here,
// have no channel for it) are not asked: the tool then relies on the agent,
// which its description tells to ask the user first, and on the client's own
// approval of the call (the tool is annotated destructive).

/** The `inputRequests` key, and the confirmation form's one field. */
const CONFIRMATION_KEY = "confirm_send";

/** How much of the message body the summary shows. */
export const PREVIEW_MAX_CHARS = 1500;

/**
 * Whether the request's client declared form elicitation (the 2026-07-28
 * per-request capabilities; `elicitation: {}` implies form mode), i.e. the
 * server may ask its user to confirm. Mirrors the SDK's own gate, which
 * refuses an `input_required` result the client cannot fulfil.
 */
export function clientCanConfirmWithUser(ctx: ServerContext): boolean {
  // The SDK types the envelope without its keys; the capabilities are the
  // validated `io.modelcontextprotocol/clientCapabilities` member.
  const envelope = ctx.mcpReq.envelope as
    | Readonly<Record<string, unknown>>
    | undefined;
  const capabilities = envelope?.[CLIENT_CAPABILITIES_META_KEY] as
    | ClientCapabilities
    | undefined;
  const elicitation = capabilities?.elicitation;
  if (elicitation === undefined || elicitation === null) return false;
  return elicitation.form !== undefined || elicitation.url === undefined;
}

/** What the summary says about the email besides the prepared send. */
export interface EmailApprovalDetails {
  /** The mailing list's name, when the email goes to one. */
  mailingListName: string | null;
  /** The message as the recipients read it: the plain text body. */
  previewText: string;
  /** e.g. `template 'welcome'` or `the text and HTML given`. */
  contentSource: string;
}

function addressList(value: string | string[] | undefined): string | null {
  if (value === undefined) return null;
  const list = Array.isArray(value) ? value : [value];
  return list.length === 0 ? null : list.join(", ");
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n… (${text.length - max} more characters)`;
}

/**
 * The summary the user approves: sender, every recipient (a mailing list by
 * name and member count), subject, transport and the start of the body.
 */
export function describeEmailForApproval(
  prepared: PreparedSend,
  details: EmailApprovalDetails,
): string {
  const { body } = prepared;
  const recipients = Array.isArray(prepared.to) ? prepared.to : [prepared.to];
  const to =
    prepared.mailingListId === null
      ? addressList(recipients)
      : `every active member of the mailing list '${details.mailingListName ?? prepared.mailingListId}' (${recipients.length} ${recipients.length === 1 ? "address" : "addresses"})`;
  const lines: string[] = [
    "An AI agent asks to send this email for you. Nothing is sent unless you confirm.",
    "",
    `From: ${prepared.from}`,
    `To: ${to}`,
  ];
  const cc = addressList(body.cc);
  if (cc !== null) lines.push(`Cc: ${cc}`);
  const bcc = addressList(body.bcc);
  if (bcc !== null) lines.push(`Bcc: ${bcc}`);
  if (body.replyTo !== undefined) lines.push(`Reply-To: ${body.replyTo}`);
  lines.push(
    `Subject: ${body.subject}`,
    `Transport: ${prepared.transportId}`,
    `Content: ${details.contentSource}`,
    "",
    truncate(details.previewText, PREVIEW_MAX_CHARS),
  );
  return lines.join("\n");
}

/**
 * The state the confirmation round carries: a digest of the summary shown,
 * so an answer only confirms the email it was given for. It travels through
 * the client and is not a secret or a security boundary (a client could
 * answer for its user anyway); it keeps an answer from confirming a
 * different email, e.g. when a list's members changed between the rounds.
 */
function confirmationState(summary: string): string {
  return createHash("sha256").update(summary).digest("hex");
}

/** The `input_required` result asking the user to confirm `summary`. */
export function askUserToConfirm(summary: string): InputRequiredResult {
  return inputRequired({
    inputRequests: {
      [CONFIRMATION_KEY]: inputRequired.elicit({
        mode: "form",
        message: summary,
        requestedSchema: {
          type: "object",
          properties: {
            [CONFIRMATION_KEY]: {
              type: "boolean",
              title: "Send this email",
              description: "Check to send the email above now.",
              default: false,
            },
          },
          required: [CONFIRMATION_KEY],
        },
      }),
    },
    requestState: confirmationState(summary),
  });
}

/**
 * The user's answer to the confirmation of `summary` carried by this call:
 * `confirmed` only when they accepted with the box checked AND the answer
 * is for this summary; `declined` when they declined, cancelled or left the
 * box unchecked; `unanswered` when the call carries no answer for it (the
 * first call, or an answer given for a different email).
 */
export function readUserConfirmation(
  ctx: ServerContext,
  summary: string,
): "confirmed" | "declined" | "unanswered" {
  const answer = inputResponse(ctx.mcpReq.inputResponses, CONFIRMATION_KEY);
  if (answer.kind !== "elicit") return "unanswered";
  if (answer.action !== "accept") return "declined";
  if (ctx.mcpReq.requestState<string>() !== confirmationState(summary)) {
    return "unanswered";
  }
  return answer.content?.[CONFIRMATION_KEY] === true ? "confirmed" : "declined";
}
