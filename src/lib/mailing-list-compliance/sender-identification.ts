// Who sends a mailing list's emails, as Canada's anti-spam law (CASL) wants
// every commercial email and every request for consent to say: the sender's
// name, a mailing address, and a way to contact them (an email address,
// phone number or website). Administrators set these at /admin/settings
// (DEPLOYMENT_SETTINGS, migration 00016); nothing here invents a default.
//
// Client-safe and dependency-free, so the admin settings page and unit
// tests can use it.

/** The deployment settings that identify a mailing list's sender. */
export interface SenderIdentificationSettings {
  /** The business (or person) sending the mail, e.g. a sole proprietorship's name. */
  sender_business_name: string | null;
  /** A postal mailing address, one or more lines. */
  sender_mailing_address: string | null;
  /** An email address, phone number or website people can reach the sender at. */
  sender_contact: string | null;
}

/** The setting names, in the order they are shown. */
export const SENDER_IDENTIFICATION_SETTING_NAMES = [
  "sender_business_name",
  "sender_mailing_address",
  "sender_contact",
] as const satisfies readonly (keyof SenderIdentificationSettings)[];

export type SenderIdentificationSettingName =
  (typeof SENDER_IDENTIFICATION_SETTING_NAMES)[number];

/** How each setting is labelled on /admin/settings and in error messages. */
export const SENDER_IDENTIFICATION_SETTING_LABELS: Record<
  SenderIdentificationSettingName,
  string
> = {
  sender_business_name: "business name",
  sender_mailing_address: "mailing address",
  sender_contact: "contact (email, phone or website)",
};

/** No sender identification configured. */
export const EMPTY_SENDER_IDENTIFICATION: SenderIdentificationSettings = {
  sender_business_name: null,
  sender_mailing_address: null,
  sender_contact: null,
};

/** A setting's value with surrounding whitespace removed; null when blank. */
export function settingValue(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** The settings that are not set (or blank), in display order. */
export function missingSenderIdentificationSettings(
  settings: SenderIdentificationSettings,
): SenderIdentificationSettingName[] {
  return SENDER_IDENTIFICATION_SETTING_NAMES.filter(
    (name) => settingValue(settings[name]) === null,
  );
}

/**
 * The sender identification as plain text lines (name, each address line,
 * contact), skipping unset settings; null when none is set. This is what
 * the list footer shows and what a consent record stores as "shown".
 */
export function formatSenderIdentification(
  settings: SenderIdentificationSettings,
): string | null {
  const lines: string[] = [];
  for (const name of SENDER_IDENTIFICATION_SETTING_NAMES) {
    const value = settingValue(settings[name]);
    if (value === null) continue;
    for (const line of value.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length > 0) lines.push(trimmed);
    }
  }
  return lines.length > 0 ? lines.join("\n") : null;
}

/** The outcome of checking a mailing-list send against the sender settings. */
export interface MailingListSendCompliance {
  /** True when the send must be refused (a real send to a public list). */
  refused: boolean;
  /** The sender identification settings that are not set. */
  missing: SenderIdentificationSettingName[];
}

/**
 * Whether a send to a mailing list may go out. A PUBLIC list's members are
 * people who joined from a public page, so every real send to it is
 * commercial email that must identify the sender: it is refused while any
 * sender identification setting is missing. Private lists (internal lists
 * like an admins list) and dry runs are never refused; `missing` still tells
 * the caller what a real send would need.
 */
export function evaluateMailingListSendCompliance(input: {
  listIsPublic: boolean;
  dryRun: boolean;
  settings: SenderIdentificationSettings;
}): MailingListSendCompliance {
  const missing = missingSenderIdentificationSettings(input.settings);
  return {
    refused: input.listIsPublic && !input.dryRun && missing.length > 0,
    missing,
  };
}

/** A sentence naming the missing settings, for error and dry-run messages. */
export function describeMissingSenderIdentification(
  missing: readonly SenderIdentificationSettingName[],
): string {
  const labels = missing.map((name) => SENDER_IDENTIFICATION_SETTING_LABELS[name]);
  return `An administrator must set the sender ${labels.join(", ")} at /admin/settings (Sender identification) before this public mailing list can be sent to.`;
}
