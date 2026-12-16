import "server-only";

import type { MailingListRegistry } from "@/lib/mail-db";
import type { MailingListDefinition } from "@/lib/mailing-list-definition";
import { sendEmailFromTemplate } from "@/lib/send-email-from-template";
import { getMailServerBaseUrl } from "@/lib/mail-server-base-url";
import {
  buildConsentPurposeSnapshot,
  settingValue,
  type ConsentRequestSource,
  type SenderIdentificationSettings,
} from "@/lib/mailing-list-compliance";
import { generateConfirmationToken } from "./generateConfirmationToken";

// A request for consent to join (or stay on) a mailing list, in two steps so
// callers can treat a storage failure and a delivery failure differently:
//
// 1. createConfirmationRequest() stores a PENDING_SUBSCRIPTIONS row (the
//    token's hash and a snapshot of what the email shows, kept for the
//    consent record) and returns the confirmation link.
// 2. sendConfirmationRequestEmail() sends the `mailing-list-confirmation`
//    template, which names the sender business, mailing address and
//    contact, states the purpose (list name and description) and says
//    consent can be withdrawn at any time.
//
// Confirming the link (POST /api/mailing-lists/confirm) records the consent.

export interface ConfirmationRequestInput {
  mailingList: MailingListDefinition;
  email: string;
  /** 'join' (the public form) or 'reconfirmation' (an existing member). */
  source: ConsentRequestSource;
  /** The deployment's sender identification, shown in the request. */
  sender: SenderIdentificationSettings;
}

export interface CreatedConfirmationRequest extends ConfirmationRequestInput {
  pending_subscription_id: string;
  confirmationUrl: string;
  expires_at: number;
}

export async function createConfirmationRequest(
  registry: MailingListRegistry,
  input: ConfirmationRequestInput & { ttl_ms: number },
): Promise<CreatedConfirmationRequest> {
  const { mailingList, email, source, sender } = input;
  const { plaintext, hash } = await generateConfirmationToken();
  const { pending_subscription_id, expires_at } =
    await registry.createPendingSubscription({
      mailing_list_id: mailingList.mailing_list_id,
      email,
      token_hash: hash,
      ttl_ms: input.ttl_ms,
      snapshot: buildConsentPurposeSnapshot({ source, mailingList, sender }),
    });
  const confirmationUrl = `${getMailServerBaseUrl()}/mailing-lists/confirm?token=${plaintext}&email=${encodeURIComponent(email)}`;
  return {
    mailingList,
    email,
    source,
    sender,
    pending_subscription_id,
    confirmationUrl,
    expires_at,
  };
}

/** Throws when the email cannot be sent. */
export async function sendConfirmationRequestEmail(
  request: CreatedConfirmationRequest,
  options: { unsubscribeUrl?: string } = {},
): Promise<void> {
  const { mailingList, email, source, sender } = request;
  const businessName = settingValue(sender.sender_business_name);
  const mailingAddress = settingValue(sender.sender_mailing_address);
  const contact = settingValue(sender.sender_contact);

  await sendEmailFromTemplate({
    subject:
      source === "reconfirmation"
        ? `Please confirm you'd like to keep receiving ${mailingList.name}`
        : `Confirm your subscription to ${mailingList.name}`,
    to: email,
    message: {
      template_id: "mailing-list-confirmation",
      template_props: {
        mailingListName: mailingList.name,
        mailingListDescription: mailingList.description,
        confirmationUrl: request.confirmationUrl,
        subscriberEmail: email,
        expiresAt: new Date(request.expires_at).toUTCString(),
        requestKind: source,
        ...(businessName !== null ? { senderBusinessName: businessName } : {}),
        ...(mailingAddress !== null
          ? { senderMailingAddress: mailingAddress }
          : {}),
        ...(contact !== null ? { senderContact: contact } : {}),
        ...(options.unsubscribeUrl !== undefined
          ? { unsubscribeUrl: options.unsubscribeUrl }
          : {}),
      },
    },
  });
}
