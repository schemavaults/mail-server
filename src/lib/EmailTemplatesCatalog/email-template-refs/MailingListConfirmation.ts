import type { FC } from "react";
import { EmailTemplatesCatalogEntry } from "../EmailTemplatesCatalogEntry";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import { getEmailBrand } from "@/email-templates/brand";
import type { MailingListConfirmationEmailProps } from "@/email-templates/mailing-list-confirmation";

export class MailingListConfirmation extends EmailTemplatesCatalogEntry<MailingListConfirmationEmailProps> {
  public id = "mailing-list-confirmation" as const satisfies string;

  public description =
    "Double opt-in mailing list subscription confirmation, written as a request for consent under Canada's anti-spam law (CASL): it names who is asking (sender business name, mailing address and contact), states the purpose (the list's name and description), and says consent can be withdrawn by unsubscribing at any time. Sent after someone asks to join a mailing list (POST /api/mailing-lists/join), and, with requestKind 'reconfirmation', when an administrator asks existing members without a consent record to confirm (POST /api/mailing-lists/reconfirm). Uses the configured brand gradient header, optional 'About this list' callout, a consent statement, a metadata table (mailing list, email, expiration), a primary CTA to confirm with a visible fallback link, and the sender identification at the bottom. Props: { mailingListName: string, confirmationUrl: string, mailingListDescription?: string, subscriberEmail?: string, expiresAt?: string, senderOrganization?: string, productName?: string, supportEmail?: string, senderBusinessName?: string, senderMailingAddress?: string (newline-separated lines), senderContact?: string, requestKind?: 'join' | 'reconfirmation', unsubscribeUrl?: string }" as const satisfies string;

  public validateProps(
    val: unknown,
  ): val is MailingListConfirmationEmailProps {
    if (typeof val !== "object" || !val) {
      throw new BadEmailTemplatePropsError(
        `Template '${this.id}' expected props to be an object, but got ${val === null ? "null" : typeof val}.`,
      );
    }
    const requiredStringKeys: readonly (keyof MailingListConfirmationEmailProps)[] =
      ["mailingListName", "confirmationUrl"];
    for (const key of requiredStringKeys) {
      if (!(key in val)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' is missing required prop '${key}' (expected string).`,
        );
      }
      if (typeof (val as Record<string, unknown>)[key] !== "string") {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected prop '${key}' to be a string, but got ${typeof (val as Record<string, unknown>)[key]}.`,
        );
      }
    }
    const optionalStringKeys: readonly (keyof MailingListConfirmationEmailProps)[] =
      [
        "mailingListDescription",
        "subscriberEmail",
        "expiresAt",
        "senderOrganization",
        "productName",
        "supportEmail",
        "senderBusinessName",
        "senderMailingAddress",
        "senderContact",
        "unsubscribeUrl",
      ];
    for (const key of optionalStringKeys) {
      if (
        key in val &&
        typeof (val as Record<string, unknown>)[key] !== "undefined" &&
        typeof (val as Record<string, unknown>)[key] !== "string"
      ) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop '${key}' to be a string when provided, but got ${typeof (val as Record<string, unknown>)[key]}.`,
        );
      }
    }
    const requestKind = (val as Record<string, unknown>).requestKind;
    if (
      requestKind !== undefined &&
      requestKind !== "join" &&
      requestKind !== "reconfirmation"
    ) {
      throw new BadEmailTemplatePropsError(
        `Template '${this.id}' expected optional prop 'requestKind' to be 'join' or 'reconfirmation' when provided.`,
      );
    }
    return true;
  }

  public async loadReactEmailTemplate(): Promise<
    FC<MailingListConfirmationEmailProps>
  > {
    const component = await import(
      "@/email-templates/mailing-list-confirmation"
    ).then((mod) => mod.default);
    return component;
  }

  public async renderPlainTextVersion(
    props: MailingListConfirmationEmailProps,
  ): Promise<string> {
    const brand = getEmailBrand();
    const nonEmpty = (value: unknown): string | undefined =>
      typeof value === "string" && value.trim().length > 0
        ? value.trim()
        : undefined;
    const productName: string = nonEmpty(props.productName) ?? brand.productName;
    const supportEmail: string =
      nonEmpty(props.supportEmail) ?? brand.supportEmail;
    const senderOrganization: string =
      nonEmpty(props.senderOrganization) ?? productName;
    const senderBusinessName: string =
      nonEmpty(props.senderBusinessName) ?? senderOrganization;
    const senderAddressLines: string[] = (
      nonEmpty(props.senderMailingAddress) ?? ""
    )
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const senderContact: string = nonEmpty(props.senderContact) ?? supportEmail;
    const isReconfirmation = props.requestKind === "reconfirmation";
    const unsubscribeUrl = nonEmpty(props.unsubscribeUrl);
    const subscriberEmail = nonEmpty(props.subscriberEmail);
    const description = nonEmpty(props.mailingListDescription);

    const lines: string[] = isReconfirmation
      ? [
          `Please confirm you'd like to keep receiving ${props.mailingListName} from ${senderBusinessName}.`,
          "",
          "Hi there,",
          "",
          `${subscriberEmail ?? "This address"} is on the ${props.mailingListName} mailing list from ${senderBusinessName}. We're asking our members to confirm that they want to keep receiving it. Confirm below to stay subscribed.`,
          "",
        ]
      : [
          `Confirm your subscription to ${props.mailingListName} on ${productName}.`,
          "",
          "Hi there,",
          "",
          `Someone — hopefully you — asked to subscribe ${subscriberEmail ?? "this address"} to ${props.mailingListName} from ${senderBusinessName}. Confirm below to start receiving messages. We won't send you anything until you do.`,
          "",
        ];

    if (description !== undefined) {
      lines.push("About this list:");
      lines.push(`  ${description}`);
      lines.push("");
    }

    lines.push(
      `By confirming, you agree to receive emails from ${senderBusinessName} sent to the ${props.mailingListName} mailing list${description !== undefined ? " (described above)" : ""}. You can withdraw your consent and unsubscribe at any time: every email to this list has an unsubscribe link.`,
    );
    lines.push("");

    lines.push(`Mailing list: ${props.mailingListName}`);
    if (subscriberEmail !== undefined) {
      lines.push(`Email: ${subscriberEmail}`);
    }
    if (typeof props.expiresAt === "string" && props.expiresAt.length > 0) {
      lines.push(`Link expires: ${props.expiresAt}`);
    }
    lines.push("");
    lines.push(`Confirm subscription: ${props.confirmationUrl}`);
    lines.push("");
    if (isReconfirmation) {
      lines.push(
        unsubscribeUrl !== undefined
          ? `Don't want these emails any more? Unsubscribe: ${unsubscribeUrl}`
          : "Don't want these emails any more? Use the unsubscribe link in any email from this list.",
      );
    } else {
      lines.push(
        "Didn't request this? You can safely ignore this email — your address will not be added unless you confirm.",
      );
    }
    lines.push(`Questions? Reach us at ${senderContact}.`);
    lines.push("");
    lines.push("This request is from:");
    lines.push(senderBusinessName);
    lines.push(...senderAddressLines);
    lines.push(senderContact);

    return lines.join("\n");
  }
}

export default MailingListConfirmation;
