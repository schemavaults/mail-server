import "server-only";

import { forbidden } from "@/lib/api/errors";
import {
  extractEmailAddress,
  senderMatchesAllowlist,
} from "@/lib/api-keys/sender-scope";
import { evaluateAudienceScope } from "@/lib/api-keys/audience-scope";
import type { MailTransportKind } from "@/lib/mail-transport";
import type { MailKeysRegistry } from "@/lib/mail-db";
import type { SendEmailRequestBody } from "@/app/api/send/send-email-request-body-schema";

type ApiKeyScopes = Awaited<ReturnType<MailKeysRegistry["getApiKeyScopes"]>>;

/**
 * Holds an API-key send to the key's scopes, throwing 403s. The transport and
 * sender dimensions are unrestricted when they have zero configured entries:
 * - transports: the resolved transport (explicit `transport` property, or
 *   the deployment default) must be in the key's allowed transports.
 * - senders: `from` (after default fallback) and `replyTo` must match the
 *   key's allowed sender entries (exact address or `*@domain`).
 * The audience dimension is the exception: it is never implicitly
 * unrestricted. A key may send to any recipient ONLY when its
 * `allow_any_audience` flag is set; otherwise its mailing-list and
 * individual-recipient entries form ONE combined allowlist (a single
 * allowlisted mailing list UUID in `to`, or individual addresses that are all
 * allowlisted; cc/bcc addresses must be allowlisted individuals too), and a
 * key with no entries at all may not send to anyone.
 */
export function enforceApiKeyScopes(
  scopes: ApiKeyScopes,
  send: {
    body: SendEmailRequestBody;
    transportId: MailTransportKind;
    from: string;
    toIsMailingListId: boolean;
  },
): void {
  const { body, transportId, from } = send;

  // Transport scope: the resolved transport (explicit or default) must be
  // allowlisted.
  if (
    scopes.allowedTransportIds.length > 0 &&
    !scopes.allowedTransportIds.includes(transportId)
  ) {
    throw forbidden(
      `This API key is not permitted to use the '${transportId}' mail transport.`,
      "transport_not_permitted",
    );
  }

  // Sender scope: `from` (after default fallback) and `replyTo` must both
  // match the key's allowed sender entries.
  if (scopes.allowedSenders.length > 0) {
    const fromAddress = extractEmailAddress(from);
    if (!senderMatchesAllowlist(fromAddress, scopes.allowedSenders)) {
      throw forbidden(
        `This API key is not permitted to send from '${fromAddress}'.`,
        "sender_not_permitted",
      );
    }
    if (body.replyTo !== undefined) {
      const replyToAddress = extractEmailAddress(body.replyTo);
      if (!senderMatchesAllowlist(replyToAddress, scopes.allowedSenders)) {
        throw forbidden(
          `This API key is not permitted to set '${replyToAddress}' as the reply-to address.`,
          "sender_not_permitted",
        );
      }
    }
  }

  // Audience scope: sending to any recipient requires the key's explicit
  // `allow_any_audience` flag. Without it, the mailing-list +
  // individual-recipient entries form one combined allowlist, and a key with
  // no entries may not send to anyone.
  const audienceDecision = evaluateAudienceScope(
    {
      allowAnyAudience: scopes.allowAnyAudience,
      allowedMailingListIds: scopes.allowedMailingListIds,
      allowedRecipientEmails: scopes.allowedRecipientEmails,
    },
    {
      to: body.to,
      toIsMailingListId: send.toIsMailingListId,
      cc: body.cc ?? undefined,
      bcc: body.bcc ?? undefined,
    },
  );
  if (!audienceDecision.allowed) {
    throw forbidden(audienceDecision.message, "audience_not_permitted");
  }
}
