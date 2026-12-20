import "server-only";

import { isOperationError } from "@schemavaults/openapi-operations";
import { badRequest, internalError } from "@/lib/api/errors";
import sendEmailFromTemplate from "@/lib/send-email-from-template";
import dispatchEmail from "@/lib/send-email";
import {
  emailTemplateIdSchema,
  renderEmailTemplate,
  type EmailTemplateId,
} from "@/lib/EmailTemplatesCatalog";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import { UnsubscribeTokensRegistry } from "@/lib/mail-db";
import { generateConfirmationToken } from "@/lib/mailing-list-confirmation-tokens/generateConfirmationToken";
import { getMailServerBaseUrl } from "@/lib/mail-server-base-url";
import {
  appendFooterToHtml,
  appendFooterToText,
  buildMailingListFooter,
  deliverToEachRecipient,
  listUnsubscribeHeaders,
  oneClickUnsubscribeUrl,
  unsubscribePageUrl,
  type SenderIdentificationSettingName,
} from "@/lib/mailing-list-compliance";
import type { PreparedMailingListSend, PreparedSend } from "./prepare-send";

/** What a send to a mailing list did. Never names a member's address. */
export interface MailingListSendResult {
  mailing_list_id: string;
  mailing_list_name: string;
  dry_run: boolean;
  /** Members the send was for (one email each). */
  recipient_count: number;
  /** Emails the transport accepted (0 for a dry run). */
  delivered_count: number;
  /** Emails that failed; the send continued with the other members. */
  failed_count: number;
  /** Sender identification settings that are not set (see prepareSend). */
  missing_sender_identification: SenderIdentificationSettingName[];
}

export interface DispatchResult {
  /** Set for a send to a mailing list. */
  mailingList: MailingListSendResult | null;
}

/** The rendered bodies of a send, before any per-member footer. */
interface RenderedContent {
  html?: string;
  text?: string;
}

function errorMessageOf(e: unknown): string | null {
  return typeof e === "object" &&
    !!e &&
    "message" in e &&
    typeof e.message === "string"
    ? e.message
    : null;
}

async function parseTemplateId(templateId: unknown): Promise<EmailTemplateId> {
  const parsed = await emailTemplateIdSchema.safeParseAsync(templateId);
  if (!parsed.success) {
    throw badRequest("Invalid template ID!", "invalid_template_id");
  }
  return parsed.data;
}

/**
 * Sends (or, for a dry run, validates and renders) a prepared email through
 * its transport, throwing `/api/send` operation errors: 400 for an invalid
 * template ID or template props, 500 when the transport fails. Logs the
 * send under `logSource` (e.g. `/api/send`).
 *
 * A send to a mailing list goes out as one email per member (see
 * `dispatchMailingListSend()`); one failed member does not stop the rest,
 * and only a send that reached nobody fails as a whole.
 */
export async function dispatchPreparedSend(
  prepared: PreparedSend,
  options: { logSource: string },
): Promise<DispatchResult> {
  const { apiKeyId, dryRun, transportId, to } = prepared;

  const authLogTag: string = apiKeyId !== null ? ` [api_key=${apiKeyId}]` : "";
  const dryRunLogTag: string = dryRun ? " [dry-run]" : "";
  const transportLogTag: string = ` [transport=${transportId}]`;
  const tags = `[${options.logSource}]${authLogTag}${dryRunLogTag}${transportLogTag}`;

  if (prepared.mailingList !== null) {
    const result = await dispatchMailingListSend(
      prepared,
      prepared.mailingList,
      tags,
    );
    return { mailingList: result };
  }

  await dispatchSingleSend(prepared);

  const verb: string = dryRun ? "validated email send to" : "sent email to";
  console.log(`${tags} Successfully ${verb}: `, to);
  return { mailingList: null };
}

/** Rethrows a send failure as the matching `/api/send` operation error. */
function toOperationError(e: unknown): never {
  if (isOperationError(e)) throw e;
  if (e instanceof BadEmailTemplatePropsError) {
    console.error("Error sending email — invalid template props: ", e.message);
    throw badRequest(e.message, "invalid_template_props");
  }

  console.error("Error sending email: ", e);

  throw internalError(
    errorMessageOf(e) ??
      "An unknown error has occurred while attempting to send email!",
    "send_failed",
  );
}

/** A send to individual recipients: one email, as requested. */
async function dispatchSingleSend(prepared: PreparedSend): Promise<void> {
  const { body, apiKeyId, dryRun, transportId, from, to } = prepared;

  const baseEmailOpts = {
    subject: body.subject,
    to,
    from,
    replyTo: body.replyTo ?? undefined,
    cc: body.cc ?? undefined,
    bcc: body.bcc ?? undefined,
    transport: transportId,
    attachments: body.attachments ?? undefined,
    // Attributes the send in the email send log (null for admins).
    apiKeyId,
  };

  // Transports throw on delivery failure (see IMailTransport), so any
  // non-thrown return here means the send was accepted.
  try {
    if ("template_id" in body.message) {
      const template_id = await parseTemplateId(body.message.template_id);

      await sendEmailFromTemplate({
        ...baseEmailOpts,
        message: {
          template_id,
          template_props: body.message.template_props as any,
        },
        dryRun,
      });
    } else if (!dryRun) {
      await dispatchEmail({
        ...baseEmailOpts,
        text: body.message.text,
        html: body.message.html,
      });
    }
  } catch (e: unknown) {
    toOperationError(e);
  }
}

/**
 * A send to a mailing list: the message is rendered once, then every member
 * gets an email of their own, addressed to them only (no member sees
 * another's address), carrying the list footer (why they get it, their
 * personal unsubscribe link, the sender identification) and
 * `List-Unsubscribe` / `List-Unsubscribe-Post` headers pointing at the
 * one-click endpoint. Each email is its own send, so the email send log
 * records one attempt per member. A failed member is logged and skipped;
 * only a send that reached no member throws (500 `send_failed`).
 */
async function dispatchMailingListSend(
  prepared: PreparedSend,
  list: PreparedMailingListSend,
  tags: string,
): Promise<MailingListSendResult> {
  const { body, apiKeyId, dryRun, transportId, from } = prepared;
  const recipients: string[] = Array.isArray(prepared.to)
    ? prepared.to
    : [prepared.to];

  const result: MailingListSendResult = {
    mailing_list_id: list.mailing_list_id,
    mailing_list_name: list.name,
    dry_run: dryRun,
    recipient_count: recipients.length,
    delivered_count: 0,
    failed_count: 0,
    missing_sender_identification: list.missingSenderIdentification,
  };

  // Render (and, for templates, validate) the message once for everyone.
  let content: RenderedContent;
  try {
    if ("template_id" in body.message) {
      const template_id = await parseTemplateId(body.message.template_id);
      content = await renderEmailTemplate(
        template_id,
        body.message.template_props,
      );
    } else {
      content = { html: body.message.html, text: body.message.text };
    }
  } catch (e: unknown) {
    toOperationError(e);
  }

  if (dryRun) {
    console.log(
      `${tags} Successfully validated email send to mailing list '${list.mailing_list_id}' (${recipients.length} members, one email each).`,
    );
    return result;
  }

  // One fresh unsubscribe token per member, stored (as hashes) before any
  // email leaves, so every link works the moment it is delivered.
  const tokens: string[] = [];
  try {
    const issued = await Promise.all(
      recipients.map(async (email) => ({
        email,
        token: await generateConfirmationToken(),
      })),
    );
    await using dbh = ServerlessDatabase.getAsyncResource();
    await new UnsubscribeTokensRegistry(dbh).createTokens(
      issued.map(({ email, token }) => ({
        token_hash: token.hash,
        mailing_list_id: list.mailing_list_id,
        email,
      })),
    );
    tokens.push(...issued.map(({ token }) => token.plaintext));
  } catch (e: unknown) {
    console.error(
      `${tags} Failed to create unsubscribe links for mailing list '${list.mailing_list_id}'; nothing was sent: `,
      e,
    );
    throw internalError(
      "Failed to prepare the mailing list's unsubscribe links; nothing was sent.",
      "send_failed",
    );
  }

  const baseUrl = getMailServerBaseUrl();
  const summary = await deliverToEachRecipient(
    recipients,
    async (recipient, index) => {
      const token = tokens[index]!;
      const footer = buildMailingListFooter({
        mailingListName: list.name,
        unsubscribeUrl: unsubscribePageUrl(baseUrl, token),
        sender: list.senderIdentification,
      });
      await dispatchEmail({
        subject: body.subject,
        to: recipient,
        from,
        replyTo: body.replyTo ?? undefined,
        transport: transportId,
        attachments: body.attachments ?? undefined,
        apiKeyId,
        html:
          content.html !== undefined
            ? appendFooterToHtml(content.html, footer.html)
            : undefined,
        text:
          content.text !== undefined
            ? appendFooterToText(content.text, footer.text)
            : undefined,
        headers: listUnsubscribeHeaders(oneClickUnsubscribeUrl(baseUrl, token)),
      });
    },
  );

  result.delivered_count = summary.delivered_count;
  result.failed_count = summary.failed.length;

  for (const failure of summary.failed) {
    console.error(
      `${tags} Failed to send to a member of mailing list '${list.mailing_list_id}' (${failure.email}): ${failure.error}`,
    );
  }

  if (summary.delivered_count === 0 && summary.failed.length > 0) {
    throw internalError(
      `Failed to send to any of the mailing list's ${recipients.length} members: ${summary.failed[0]!.error}`,
      "send_failed",
    );
  }

  console.log(
    `${tags} Sent email to mailing list '${list.mailing_list_id}': ${summary.delivered_count} of ${recipients.length} members, one email each.`,
  );
  return result;
}
