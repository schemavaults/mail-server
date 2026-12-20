// The footer appended to every email sent to a mailing list, template-based
// and raw HTML/text alike: why the recipient gets it, their personal
// unsubscribe link, and the sender identification (business name, mailing
// address, contact) when an administrator has set it.
//
// Dependency-free and pure, so it is unit tested directly.

import {
  formatSenderIdentification,
  settingValue,
  type SenderIdentificationSettings,
} from "./sender-identification";

export interface MailingListFooterInput {
  /** The list's name, as the reason the recipient gets the email. */
  mailingListName: string;
  /** The recipient's personal unsubscribe page link. */
  unsubscribeUrl: string;
  sender: SenderIdentificationSettings;
}

export interface MailingListFooter {
  html: string;
  text: string;
}

/** Escapes text for HTML element content and double-quoted attributes. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const WEB_URL_PATTERN = /^https?:\/\/[^\s<>"]+$/i;

/** A link for the contact setting: mailto: for an address, the URL itself for a website. */
export function contactHref(contact: string): string | null {
  if (EMAIL_PATTERN.test(contact)) return `mailto:${contact}`;
  if (WEB_URL_PATTERN.test(contact)) return contact;
  return null;
}

function receivingReason(mailingListName: string): string {
  return `You're receiving this email because you joined the mailing list "${mailingListName}".`;
}

/** The plain text footer, starting with the conventional "-- " separator. */
export function buildMailingListFooterText(
  input: MailingListFooterInput,
): string {
  const lines: string[] = [
    "-- ",
    receivingReason(input.mailingListName),
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ];
  const identification = formatSenderIdentification(input.sender);
  if (identification !== null) {
    lines.push("", ...identification.split("\n"));
  }
  return lines.join("\n");
}

const FOOTER_STYLE =
  "margin:24px auto 0 auto;max-width:560px;padding:16px 8px 0 8px;border-top:1px solid #e2e8f0;color:#64748b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:12px;line-height:1.6;text-align:center;";
const PARAGRAPH_STYLE = "margin:0 0 8px 0;";
const LINK_STYLE = "color:#64748b;text-decoration:underline;";

/** The HTML footer: one self-contained block with inline styles. */
export function buildMailingListFooterHtml(
  input: MailingListFooterInput,
): string {
  const unsubscribeHref = escapeHtml(input.unsubscribeUrl);
  const parts: string[] = [
    `<p style="${PARAGRAPH_STYLE}">${escapeHtml(receivingReason(input.mailingListName))} <a href="${unsubscribeHref}" style="${LINK_STYLE}">Unsubscribe</a></p>`,
  ];

  const senderLines: string[] = [];
  const businessName = settingValue(input.sender.sender_business_name);
  if (businessName !== null) {
    senderLines.push(`<strong>${escapeHtml(businessName)}</strong>`);
  }
  const mailingAddress = settingValue(input.sender.sender_mailing_address);
  if (mailingAddress !== null) {
    senderLines.push(
      mailingAddress
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .map(escapeHtml)
        .join("<br>"),
    );
  }
  const contact = settingValue(input.sender.sender_contact);
  if (contact !== null) {
    const href = contactHref(contact);
    senderLines.push(
      href === null
        ? escapeHtml(contact)
        : `<a href="${escapeHtml(href)}" style="${LINK_STYLE}">${escapeHtml(contact)}</a>`,
    );
  }
  if (senderLines.length > 0) {
    parts.push(`<p style="${PARAGRAPH_STYLE}">${senderLines.join("<br>")}</p>`);
  }

  return `<div data-mailing-list-footer="" style="${FOOTER_STYLE}">${parts.join("")}</div>`;
}

export function buildMailingListFooter(
  input: MailingListFooterInput,
): MailingListFooter {
  return {
    html: buildMailingListFooterHtml(input),
    text: buildMailingListFooterText(input),
  };
}

/**
 * Inserts the footer before the document's last `</body>` (so it renders
 * inside the email's body), or appends it when the HTML has no body tag.
 */
export function appendFooterToHtml(html: string, footerHtml: string): string {
  const closingBody = html.toLowerCase().lastIndexOf("</body");
  if (closingBody === -1) return `${html}${footerHtml}`;
  return `${html.slice(0, closingBody)}${footerHtml}${html.slice(closingBody)}`;
}

/** Appends the footer after a blank line. */
export function appendFooterToText(text: string, footerText: string): string {
  return `${text.replace(/\s+$/, "")}\n\n${footerText}\n`;
}
