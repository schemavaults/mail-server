import "server-only";

import { isOperationError } from "@schemavaults/openapi-operations";
import { badRequest, internalError } from "@/lib/api/errors";
import sendEmailFromTemplate from "@/lib/send-email-from-template";
import dispatchEmail from "@/lib/send-email";
import {
  emailTemplateIdSchema,
  type EmailTemplateId,
} from "@/lib/EmailTemplatesCatalog";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import type { PreparedSend } from "./prepare-send";

/**
 * Sends (or, for a dry run, validates and renders) a prepared email through
 * its transport, throwing `/api/send` operation errors: 400 for an invalid
 * template ID or template props, 500 when the transport fails. Logs the
 * send under `logSource` (e.g. `/api/send`).
 */
export async function dispatchPreparedSend(
  prepared: PreparedSend,
  options: { logSource: string },
): Promise<void> {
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
      const parsed_template_id = await emailTemplateIdSchema.safeParseAsync(
        body.message.template_id,
      );
      if (!parsed_template_id.success) {
        throw badRequest("Invalid template ID!", "invalid_template_id");
      }
      const template_id: EmailTemplateId = parsed_template_id.data;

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
    if (isOperationError(e)) throw e;
    if (e instanceof BadEmailTemplatePropsError) {
      console.error("Error sending email — invalid template props: ", e.message);
      throw badRequest(e.message, "invalid_template_props");
    }

    console.error("Error sending email: ", e);

    throw internalError(
      typeof e === "object" &&
        !!e &&
        "message" in e &&
        typeof e.message === "string"
        ? e.message
        : "An unknown error has occurred while attempting to send email!",
      "send_failed",
    );
  }

  const authLogTag: string = apiKeyId !== null ? ` [api_key=${apiKeyId}]` : "";
  const dryRunLogTag: string = dryRun ? " [dry-run]" : "";
  const transportLogTag: string = ` [transport=${transportId}]`;
  const verb: string = dryRun ? "validated email send to" : "sent email to";
  const tags = `[${options.logSource}]${authLogTag}${dryRunLogTag}${transportLogTag}`;
  if (prepared.mailingListId !== null) {
    console.log(
      `${tags} Successfully ${verb} mailing list '${prepared.mailingListId}' (${(to as string[]).length} recipients): `,
      to,
    );
  } else {
    console.log(`${tags} Successfully ${verb}: `, to);
  }
}
