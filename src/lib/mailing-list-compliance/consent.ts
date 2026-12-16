// Proof of consent for mailing-list subscriptions (CASL: the sender must be
// able to show when, for what purpose and in what manner consent was given).
//
// When a confirmation request is emailed (a join from the public form, or an
// administrator's re-confirmation request), its PENDING_SUBSCRIPTIONS row
// keeps a snapshot of what the request showed: the list's name and
// description and the sender identification. When the link is confirmed,
// the snapshot is copied onto the SUBSCRIBERS row with the request and
// confirmation times and the manner (migration 00017). Rows without a
// confirmation time joined before consent was recorded. No IP address or
// user agent is ever stored.
//
// Dependency-free, so unit tests and client components can use it.

import {
  formatSenderIdentification,
  type SenderIdentificationSettings,
} from "./sender-identification";

/** The one manner consent is collected in: a link emailed to the address and clicked. */
export const CONSENT_METHOD_DOUBLE_OPT_IN_EMAIL = "double_opt_in_email";
export type ConsentMethod = typeof CONSENT_METHOD_DOUBLE_OPT_IN_EMAIL;

/** What started the confirmation request. */
export const CONSENT_REQUEST_SOURCES = ["join", "reconfirmation"] as const;
export type ConsentRequestSource = (typeof CONSENT_REQUEST_SOURCES)[number];

/** What a confirmation request showed, stored with it. */
export interface ConsentPurposeSnapshot {
  consent_request_source: ConsentRequestSource;
  consent_list_name: string;
  consent_list_description: string | null;
  /** The sender identification lines shown; null when none was configured. */
  consent_sender_identification: string | null;
}

export function buildConsentPurposeSnapshot(input: {
  source: ConsentRequestSource;
  mailingList: { name: string; description: string };
  sender: SenderIdentificationSettings;
}): ConsentPurposeSnapshot {
  const description = input.mailingList.description.trim();
  return {
    consent_request_source: input.source,
    consent_list_name: input.mailingList.name,
    consent_list_description: description.length > 0 ? description : null,
    consent_sender_identification: formatSenderIdentification(input.sender),
  };
}

/** The consent columns of a SUBSCRIBERS row once the address confirmed. */
export interface SubscriberConsentRecord {
  consent_requested_at: number;
  consent_confirmed_at: number;
  consent_method: ConsentMethod;
  consent_request_source: ConsentRequestSource | null;
  consent_list_name: string | null;
  consent_list_description: string | null;
  consent_sender_identification: string | null;
}

/**
 * The consent record for a confirmed request. A request made before
 * snapshots were stored (`snapshot` fields null) still records its times
 * and manner, with the purpose left unknown (null).
 */
export function buildSubscriberConsentRecord(input: {
  requested_at: number;
  confirmed_at: number;
  snapshot: {
    [K in keyof ConsentPurposeSnapshot]?: ConsentPurposeSnapshot[K] | null;
  } | null;
}): SubscriberConsentRecord {
  const snapshot = input.snapshot ?? {};
  return {
    consent_requested_at: input.requested_at,
    consent_confirmed_at: input.confirmed_at,
    consent_method: CONSENT_METHOD_DOUBLE_OPT_IN_EMAIL,
    consent_request_source: snapshot.consent_request_source ?? null,
    consent_list_name: snapshot.consent_list_name ?? null,
    consent_list_description: snapshot.consent_list_description ?? null,
    consent_sender_identification:
      snapshot.consent_sender_identification ?? null,
  };
}
