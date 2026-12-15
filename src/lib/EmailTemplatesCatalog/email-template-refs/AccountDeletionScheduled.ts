import type { FC } from "react";
import { EmailTemplatesCatalogEntry } from "../EmailTemplatesCatalogEntry";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import { getEmailBrand } from "@/email-templates/brand";
import type {
  AccountDeletionItemEntry,
  AccountDeletionScheduledEmailProps,
} from "@/email-templates/account-deletion-scheduled";

export class AccountDeletionScheduled extends EmailTemplatesCatalogEntry<AccountDeletionScheduledEmailProps> {
  public id = "account-deletion-scheduled" as const satisfies string;

  public description =
    "Account-deletion-scheduled email sent when a user (or an admin acting on a GDPR/CCPA erasure request) asks for an account to be deleted and a cancellation grace period has started. The destructive counterpart to 'data-export-ready'. Uses a red gradient header mirroring the theme's `--destructive` token in both schemes, a destructive countdown panel with the days left to cancel and the exact deletion date, a prominent 'Keep my account' cancellation CTA with a visible fallback link, an amber 'before the deadline' checklist mirroring the theme's `--warning` token (optionally linking a data export), an optional 'What gets deleted' dataset table, a request-details table (account, organization, request ID, requested at, requesting address and IP, cancellation window, deletion date), an optional legal-retention note, and a do-not-forward security note plus a support escalation path for deletions the recipient did not request. Props: { cancelDeletionUrl: string, deletionDate: string, recipientName?: string, accountEmail?: string, organizationName?: string, requestId?: string, requestedAt?: string, requestedByEmail?: string, requestedByIpAddress?: string, gracePeriodDays?: number, daysRemaining?: number, dataExportUrl?: string, deletedItems?: Array<{ label: string, detail?: string }>, legalRetentionNote?: string, helpUrl?: string, productName?: string, supportEmail?: string }" as const satisfies string;

  public validateProps(
    val: unknown,
  ): val is AccountDeletionScheduledEmailProps {
    if (typeof val !== "object" || !val) {
      throw new BadEmailTemplatePropsError(
        `Template '${this.id}' expected props to be an object, but got ${val === null ? "null" : typeof val}.`,
      );
    }
    const requiredStringKeys: readonly (keyof AccountDeletionScheduledEmailProps)[] =
      ["cancelDeletionUrl", "deletionDate"];
    for (const key of requiredStringKeys) {
      if (!(key in val)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' is missing required prop '${key}' (expected string).`,
        );
      }
      const value = (val as Record<string, unknown>)[key];
      if (typeof value !== "string") {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected prop '${key}' to be a string, but got ${typeof value}.`,
        );
      }
      if (value.length === 0) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected prop '${key}' to be a non-empty string.`,
        );
      }
    }
    const optionalStringKeys: readonly (keyof AccountDeletionScheduledEmailProps)[] =
      [
        "recipientName",
        "accountEmail",
        "organizationName",
        "requestId",
        "requestedAt",
        "requestedByEmail",
        "requestedByIpAddress",
        "dataExportUrl",
        "legalRetentionNote",
        "helpUrl",
        "productName",
        "supportEmail",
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
    const optionalCountKeys: readonly (keyof AccountDeletionScheduledEmailProps)[] =
      ["gracePeriodDays", "daysRemaining"];
    for (const key of optionalCountKeys) {
      if (
        !(key in val) ||
        typeof (val as Record<string, unknown>)[key] === "undefined"
      ) {
        continue;
      }
      const value = (val as Record<string, unknown>)[key];
      if (typeof value !== "number") {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop '${key}' to be a number when provided, but got ${typeof value}.`,
        );
      }
      if (!Number.isFinite(value)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop '${key}' to be a finite number, but got ${value}.`,
        );
      }
      if (value < 0) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop '${key}' to be non-negative, but got ${value}.`,
        );
      }
    }
    if ("deletedItems" in val && typeof val.deletedItems !== "undefined") {
      if (!Array.isArray(val.deletedItems)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'deletedItems' to be an array of {label,detail?} when provided, but got ${typeof val.deletedItems}.`,
        );
      }
      for (let i = 0; i < val.deletedItems.length; i++) {
        const entry: unknown = val.deletedItems[i];
        if (typeof entry !== "object" || entry === null) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected 'deletedItems[${i}]' to be an object, but got ${entry === null ? "null" : typeof entry}.`,
          );
        }
        const label = (entry as Record<string, unknown>).label;
        if (typeof label !== "string" || label.length === 0) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected 'deletedItems[${i}].label' to be a non-empty string.`,
          );
        }
        const detail = (entry as Record<string, unknown>).detail;
        if (typeof detail !== "undefined" && typeof detail !== "string") {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected 'deletedItems[${i}].detail' to be a string when provided, but got ${typeof detail}.`,
          );
        }
      }
    }
    return true;
  }

  public async loadReactEmailTemplate(): Promise<
    FC<AccountDeletionScheduledEmailProps>
  > {
    const component = await import(
      "@/email-templates/account-deletion-scheduled"
    ).then((mod) => mod.default);
    return component;
  }

  public async renderPlainTextVersion(
    props: AccountDeletionScheduledEmailProps,
  ): Promise<string> {
    const brand = getEmailBrand();
    const nonEmpty = (value: unknown): string | undefined =>
      typeof value === "string" && value.length > 0 ? value : undefined;
    const wholeCount = (value: unknown): number | undefined =>
      typeof value === "number" && Number.isFinite(value) && value >= 0
        ? Math.floor(value)
        : undefined;
    const pluralDays = (days: number): string =>
      `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}`;

    const productName: string =
      nonEmpty(props.productName) ?? brand.productName;
    const supportEmail: string =
      nonEmpty(props.supportEmail) ?? brand.supportEmail;
    const greetingName: string = nonEmpty(props.recipientName) ?? "there";

    const deletionDate: string =
      nonEmpty(props.deletionDate) ?? "the scheduled date";
    const accountEmail: string | undefined = nonEmpty(props.accountEmail);
    const organizationName: string | undefined = nonEmpty(
      props.organizationName,
    );
    const requestId: string | undefined = nonEmpty(props.requestId);
    const requestedAt: string | undefined = nonEmpty(props.requestedAt);
    const requestedByEmail: string | undefined = nonEmpty(
      props.requestedByEmail,
    );
    const requestedByIpAddress: string | undefined = nonEmpty(
      props.requestedByIpAddress,
    );
    const gracePeriodDays: number | undefined = wholeCount(
      props.gracePeriodDays,
    );
    const daysRemaining: number | undefined = wholeCount(props.daysRemaining);
    const dataExportUrl: string | undefined = nonEmpty(props.dataExportUrl);
    const legalRetentionNote: string | undefined = nonEmpty(
      props.legalRetentionNote,
    );
    const helpUrl: string | undefined = nonEmpty(props.helpUrl);
    const deletedItems: AccountDeletionItemEntry[] = Array.isArray(
      props.deletedItems,
    )
      ? props.deletedItems
      : [];

    const countdownLabel: string =
      typeof daysRemaining === "number"
        ? daysRemaining === 0
          ? "DELETING TODAY"
          : `${pluralDays(daysRemaining).toUpperCase()} LEFT TO CANCEL`
        : "SCHEDULED FOR DELETION";

    const lines: string[] = [
      `Your ${productName} account is scheduled for deletion.`,
      "",
      `Hi ${greetingName},`,
      "",
      `We received a request to permanently delete${accountEmail ? " the " : " your "}${productName} account${accountEmail ? ` for ${accountEmail}` : ""}${organizationName ? ` in ${organizationName}` : ""}. Nothing has been erased yet — if this wasn't you, or you've changed your mind, you can still stop it.`,
      "",
      countdownLabel,
      `  ${deletionDate}`,
      "  On this date your account and its data are erased permanently. This cannot be undone afterwards.",
      "",
      `Keep my account: ${props.cancelDeletionUrl}`,
      "",
      `Before ${deletionDate}:`,
    ];

    if (dataExportUrl) {
      lines.push(
        `  - Download a copy of your data while you still can: ${dataExportUrl}`,
      );
      lines.push(
        "  - Hand over anything your team still needs, such as shared documents or API integrations you own.",
      );
    } else {
      lines.push(
        "  - Download a copy of anything you want to keep, and hand over anything your team still needs, such as shared documents or API integrations you own.",
      );
    }
    lines.push("");

    if (deletedItems.length > 0) {
      lines.push("What gets deleted:");
      for (const entry of deletedItems) {
        const detail: string | undefined = nonEmpty(entry.detail);
        lines.push(`  - ${entry.label}${detail ? ` — ${detail}` : ""}`);
      }
      lines.push("");
    }

    lines.push("Request details:");
    if (accountEmail) {
      lines.push(`  Account: ${accountEmail}`);
    }
    if (organizationName) {
      lines.push(`  Organization: ${organizationName}`);
    }
    if (requestId) {
      lines.push(`  Request ID: ${requestId}`);
    }
    if (requestedAt) {
      lines.push(`  Requested: ${requestedAt}`);
    }
    if (requestedByEmail) {
      lines.push(`  Requested by: ${requestedByEmail}`);
    }
    if (requestedByIpAddress) {
      lines.push(`  IP address: ${requestedByIpAddress}`);
    }
    if (typeof gracePeriodDays === "number") {
      lines.push(`  Cancellation window: ${pluralDays(gracePeriodDays)}`);
    }
    lines.push(`  Deletes on: ${deletionDate}`);
    lines.push("");

    if (legalRetentionNote) {
      lines.push(`What we have to keep: ${legalRetentionNote}`);
      lines.push("");
    }

    lines.push(
      "The cancellation link above is tied to this request and should be treated like a password — anyone who has it can stop or restore the deletion, so please don't forward this email.",
    );
    lines.push("");

    if (helpUrl) {
      lines.push(`How account deletion works: ${helpUrl}`);
      lines.push("");
    }

    lines.push(
      `Didn't request this? Use the link above to keep your account, then contact us right away at ${supportEmail}${
        requestId ? ` and quote request ID ${requestId}` : ""
      }.`,
    );

    return lines.join("\n");
  }
}

export default AccountDeletionScheduled;
