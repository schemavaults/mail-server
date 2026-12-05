import type { FC } from "react";
import { EmailTemplatesCatalogEntry } from "../EmailTemplatesCatalogEntry";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import { getEmailBrand } from "@/email-templates/brand";
import {
  formatDaysRemaining,
  type AccountDeletionScheduledEmailProps,
  type AccountDeletionScopeEntry,
} from "@/email-templates/account-deletion-scheduled";

export class AccountDeletionScheduled extends EmailTemplatesCatalogEntry<AccountDeletionScheduledEmailProps> {
  public id = "account-deletion-scheduled" as const satisfies string;

  public description =
    "Account-deletion-scheduled email sent when a user (or a workspace owner) requests permanent account deletion and the account enters its grace period, so the recipient can still cancel. Uses a destructive gradient header mirroring the @schemavaults/theme `--destructive` token in both schemes (#ef4444 → #7f1d1d), a countdown panel with the days left to cancel and an email-safe table-cell grace-period progress bar, a reversible 'Keep my account' CTA in the brand accent (never a destructive-coloured button) with a visible fallback link, an optional amber 'Download your data first' nudge mirroring the theme's `--warning` token, an optional 'What gets deleted' scope table, an optional retained-data note for records kept under tax/legal retention, a deletion-request detail table (account, organization, requested at/by, IP, approximate location, grace period, deletion date, request ID), and a \"Didn't ask for this?\" account-takeover escape hatch. Props: { cancelDeletionUrl: string, deletionDate: string, recipientName?: string, accountEmail?: string, organizationName?: string, daysRemaining?: number, gracePeriodDays?: number, requestedAt?: string, requestedBy?: string, requestIpAddress?: string, requestLocation?: string, requestId?: string, dataExportUrl?: string, retainedDataNote?: string, deletionScope?: Array<{ label: string, detail?: string }>, productName?: string, supportEmail?: string }" as const satisfies string;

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
        "requestedAt",
        "requestedBy",
        "requestIpAddress",
        "requestLocation",
        "requestId",
        "dataExportUrl",
        "retainedDataNote",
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
    const optionalDayCountKeys: readonly (keyof AccountDeletionScheduledEmailProps)[] =
      ["daysRemaining", "gracePeriodDays"];
    for (const key of optionalDayCountKeys) {
      if (!(key in val)) {
        continue;
      }
      const value = (val as Record<string, unknown>)[key];
      if (typeof value === "undefined") {
        continue;
      }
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
      if (!Number.isInteger(value)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop '${key}' to be a whole number of days, but got ${value}.`,
        );
      }
      if (value < 0) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop '${key}' to be non-negative, but got ${value}.`,
        );
      }
    }
    if (
      typeof (val as Record<string, unknown>).daysRemaining === "number" &&
      typeof (val as Record<string, unknown>).gracePeriodDays === "number" &&
      ((val as Record<string, unknown>).daysRemaining as number) >
        ((val as Record<string, unknown>).gracePeriodDays as number)
    ) {
      throw new BadEmailTemplatePropsError(
        `Template '${this.id}' expected 'daysRemaining' (${(val as Record<string, unknown>).daysRemaining}) to be less than or equal to 'gracePeriodDays' (${(val as Record<string, unknown>).gracePeriodDays}).`,
      );
    }
    if ("deletionScope" in val && typeof val.deletionScope !== "undefined") {
      if (!Array.isArray(val.deletionScope)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'deletionScope' to be an array of {label,detail?} when provided, but got ${typeof val.deletionScope}.`,
        );
      }
      for (let i = 0; i < val.deletionScope.length; i++) {
        const entry: unknown = val.deletionScope[i];
        if (typeof entry !== "object" || entry === null) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected 'deletionScope[${i}]' to be an object, but got ${entry === null ? "null" : typeof entry}.`,
          );
        }
        const label = (entry as Record<string, unknown>).label;
        if (typeof label !== "string" || label.length === 0) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected 'deletionScope[${i}].label' to be a non-empty string.`,
          );
        }
        const detail = (entry as Record<string, unknown>).detail;
        if (typeof detail !== "undefined" && typeof detail !== "string") {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected 'deletionScope[${i}].detail' to be a string when provided, but got ${typeof detail}.`,
          );
        }
      }
    }
    return true;
  }

  public async loadReactEmailTemplate(): Promise<
    FC<AccountDeletionScheduledEmailProps>
  > {
    const component =
      await import("@/email-templates/account-deletion-scheduled").then(
        (mod) => mod.default,
      );
    return component;
  }

  public async renderPlainTextVersion(
    props: AccountDeletionScheduledEmailProps,
  ): Promise<string> {
    const brand = getEmailBrand();
    const nonEmpty = (value: unknown): string | undefined =>
      typeof value === "string" && value.length > 0 ? value : undefined;
    const wholeNonNegative = (value: unknown): number | undefined =>
      typeof value === "number" &&
      Number.isFinite(value) &&
      Number.isInteger(value) &&
      value >= 0
        ? value
        : undefined;

    const productName: string =
      nonEmpty(props.productName) ?? brand.productName;
    const supportEmail: string =
      nonEmpty(props.supportEmail) ?? brand.supportEmail;
    const greetingName: string = nonEmpty(props.recipientName) ?? "there";

    const deletionDate: string =
      nonEmpty(props.deletionDate) ?? "the end of the grace period";
    const accountEmail: string | undefined = nonEmpty(props.accountEmail);
    const organizationName: string | undefined = nonEmpty(
      props.organizationName,
    );
    const requestId: string | undefined = nonEmpty(props.requestId);
    const dataExportUrl: string | undefined = nonEmpty(props.dataExportUrl);
    const retainedDataNote: string | undefined = nonEmpty(
      props.retainedDataNote,
    );
    const daysRemaining: number | undefined = wholeNonNegative(
      props.daysRemaining,
    );
    const gracePeriodDays: number | undefined = wholeNonNegative(
      props.gracePeriodDays,
    );
    const deletionScope: AccountDeletionScopeEntry[] = Array.isArray(
      props.deletionScope,
    )
      ? props.deletionScope
      : [];

    const lines: string[] = [
      `Your ${productName} account is scheduled for deletion.`,
      "",
      `Hi ${greetingName},`,
      "",
      `We received a request to permanently delete ${accountEmail ?? "your account"}${
        organizationName ? ` and the ${organizationName} workspace` : ""
      }. Nothing has been deleted yet — the account is deactivated and held until ${deletionDate}, and you can cancel at any point before then.`,
      "",
    ];

    if (typeof daysRemaining === "number") {
      lines.push(
        `TIME LEFT TO CANCEL: ${formatDaysRemaining(daysRemaining)}`,
        `  Deletion runs ${deletionDate}${
          typeof gracePeriodDays === "number"
            ? ` (${gracePeriodDays.toLocaleString("en-US")}-day grace period)`
            : ""
        }`,
      );
    } else {
      lines.push(`DELETES ON: ${deletionDate}`);
    }
    lines.push("");
    lines.push(`Keep my account: ${props.cancelDeletionUrl}`);
    lines.push("");

    if (dataExportUrl) {
      lines.push(
        `Download your data first: if you do want the account closed, export your data before ${deletionDate} — after the deletion runs we can't recover it.`,
        `Request a data export: ${dataExportUrl}`,
        "",
      );
    }

    if (deletionScope.length > 0) {
      lines.push("What gets deleted:");
      for (const entry of deletionScope) {
        const detail: string | undefined = nonEmpty(entry.detail);
        lines.push(`  - ${entry.label}${detail ? ` — ${detail}` : ""}`);
      }
      lines.push("");
    }

    if (retainedDataNote) {
      lines.push(retainedDataNote, "");
    }

    const detailLines: string[] = [];
    if (accountEmail) {
      detailLines.push(`Account: ${accountEmail}`);
    }
    if (organizationName) {
      detailLines.push(`Organization: ${organizationName}`);
    }
    if (nonEmpty(props.requestedAt)) {
      detailLines.push(`Requested: ${props.requestedAt}`);
    }
    if (nonEmpty(props.requestedBy)) {
      detailLines.push(`Requested by: ${props.requestedBy}`);
    }
    if (nonEmpty(props.requestIpAddress)) {
      detailLines.push(`IP address: ${props.requestIpAddress}`);
    }
    if (nonEmpty(props.requestLocation)) {
      detailLines.push(`Approx. location: ${props.requestLocation}`);
    }
    if (typeof gracePeriodDays === "number") {
      detailLines.push(
        `Grace period: ${gracePeriodDays.toLocaleString("en-US")} ${
          gracePeriodDays === 1 ? "day" : "days"
        }`,
      );
    }
    detailLines.push(`Deletes on: ${deletionDate}`);
    if (requestId) {
      detailLines.push(`Request ID: ${requestId}`);
    }
    lines.push("Deletion request details:");
    for (const detailLine of detailLines) {
      lines.push(`  ${detailLine}`);
    }
    lines.push("");

    lines.push(
      "Didn't ask for this?",
      `Someone with access to your account requested the deletion. Cancel it now (${props.cancelDeletionUrl}), change your password, and contact us at ${supportEmail}${
        requestId ? ` quoting request ID ${requestId}` : ""
      }.`,
    );

    return lines.join("\n");
  }
}

export default AccountDeletionScheduled;
