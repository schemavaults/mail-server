import type { FC } from "react";
import { EmailTemplatesCatalogEntry } from "../EmailTemplatesCatalogEntry";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import { getEmailBrand } from "@/email-templates/brand";
import type { PaymentMethodExpiringEmailProps } from "@/email-templates/payment-method-expiring";

export class PaymentMethodExpiring extends EmailTemplatesCatalogEntry<PaymentMethodExpiringEmailProps> {
  public id = "payment-method-expiring" as const satisfies string;

  public description =
    "Advance dunning notice sent before the card on file expires, so a customer can replace it before a renewal is declined (the failure 'payment-failed' reports after the fact). Shows a dark card plate restating the exact payment method — brand, masked number, cardholder and the expiry date in the accent colour — a billing-details panel (payment method, cardholder, expiry, plan, next charge), an optional list of what is billed to the card, an 'Update payment method' CTA with a copyable link, a consequences callout, and an anti-phishing reminder that card details are never requested by email. Severity follows the @schemavaults/theme semantic palettes: the --warning amber while the card is still valid, escalating to --destructive red once 'daysUntilExpiry' is 0 or negative (the heading, pill, CTA label and callout copy all switch to the expired wording). Props: { cardBrand: string, cardLast4: string, expiryDate: string, updatePaymentMethodUrl: string, recipientName?: string, cardholderName?: string, daysUntilExpiry?: number, nextChargeDate?: string, nextChargeAmount?: string, planName?: string, affectedSubscriptions?: string[], manageBillingUrl?: string, productName?: string, supportEmail?: string }" as const satisfies string;

  public validateProps(val: unknown): val is PaymentMethodExpiringEmailProps {
    if (typeof val !== "object" || !val) {
      throw new BadEmailTemplatePropsError(
        `Template '${this.id}' expected props to be an object, but got ${val === null ? "null" : typeof val}.`,
      );
    }
    const requiredStringKeys: readonly (keyof PaymentMethodExpiringEmailProps)[] =
      ["cardBrand", "cardLast4", "expiryDate", "updatePaymentMethodUrl"];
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
    const optionalStringKeys: readonly (keyof PaymentMethodExpiringEmailProps)[] =
      [
        "recipientName",
        "cardholderName",
        "nextChargeDate",
        "nextChargeAmount",
        "planName",
        "manageBillingUrl",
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
    if (
      "daysUntilExpiry" in val &&
      typeof val.daysUntilExpiry !== "undefined"
    ) {
      if (typeof val.daysUntilExpiry !== "number") {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'daysUntilExpiry' to be a number when provided, but got ${typeof val.daysUntilExpiry}.`,
        );
      }
      if (!Number.isFinite(val.daysUntilExpiry)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'daysUntilExpiry' to be a finite number, but got ${val.daysUntilExpiry}.`,
        );
      }
    }
    if (
      "affectedSubscriptions" in val &&
      typeof val.affectedSubscriptions !== "undefined"
    ) {
      if (!Array.isArray(val.affectedSubscriptions)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'affectedSubscriptions' to be an array of strings when provided, but got ${typeof val.affectedSubscriptions}.`,
        );
      }
      for (let i = 0; i < val.affectedSubscriptions.length; i++) {
        const entry: unknown = val.affectedSubscriptions[i];
        if (typeof entry !== "string") {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected every entry of prop 'affectedSubscriptions' to be a string, but entry at index ${i} is ${entry === null ? "null" : typeof entry}.`,
          );
        }
      }
    }
    return true;
  }

  public async loadReactEmailTemplate(): Promise<
    FC<PaymentMethodExpiringEmailProps>
  > {
    const component =
      await import("@/email-templates/payment-method-expiring").then(
        (mod) => mod.default,
      );
    return component;
  }

  public async renderPlainTextVersion(
    props: PaymentMethodExpiringEmailProps,
  ): Promise<string> {
    const brand = getEmailBrand();
    const productName: string =
      typeof props.productName === "string" && props.productName.length > 0
        ? props.productName
        : brand.productName;
    const supportEmail: string =
      typeof props.supportEmail === "string" && props.supportEmail.length > 0
        ? props.supportEmail
        : brand.supportEmail;
    const greetingName: string =
      typeof props.recipientName === "string" && props.recipientName.length > 0
        ? props.recipientName
        : "there";
    const cardholderName: string | undefined =
      typeof props.cardholderName === "string" &&
      props.cardholderName.length > 0
        ? props.cardholderName
        : undefined;
    const planName: string | undefined =
      typeof props.planName === "string" && props.planName.length > 0
        ? props.planName
        : undefined;
    const manageBillingUrl: string | undefined =
      typeof props.manageBillingUrl === "string" &&
      props.manageBillingUrl.length > 0
        ? props.manageBillingUrl
        : undefined;
    const nextChargeDate: string | undefined =
      typeof props.nextChargeDate === "string" &&
      props.nextChargeDate.length > 0
        ? props.nextChargeDate
        : undefined;
    const nextChargeAmount: string | undefined =
      typeof props.nextChargeAmount === "string" &&
      props.nextChargeAmount.length > 0
        ? props.nextChargeAmount
        : undefined;

    const safeDaysUntilExpiry: number | undefined =
      typeof props.daysUntilExpiry === "number" &&
      Number.isFinite(props.daysUntilExpiry)
        ? Math.trunc(props.daysUntilExpiry)
        : undefined;
    const hasExpired: boolean =
      safeDaysUntilExpiry !== undefined && safeDaysUntilExpiry <= 0;

    const cardLabel = `${props.cardBrand} ending in ${props.cardLast4}`;

    const headingText: string = hasExpired
      ? "Your card on file has expired."
      : safeDaysUntilExpiry === undefined
        ? `Your ${props.cardBrand} card expires ${props.expiryDate}.`
        : safeDaysUntilExpiry === 1
          ? `Your ${props.cardBrand} card expires tomorrow.`
          : `Your ${props.cardBrand} card expires in ${safeDaysUntilExpiry} days.`;

    const lines: string[] = [
      headingText,
      "",
      `Hi ${greetingName},`,
      "",
      hasExpired
        ? `The card we have on file for your ${productName} account expired on ${props.expiryDate}, so we can no longer charge it. Add a new payment method to keep your subscription active.`
        : `The card we have on file for your ${productName} account expires on ${props.expiryDate}. Update it before then and nothing else changes${
            nextChargeDate
              ? ` - your next charge is scheduled for ${nextChargeDate}`
              : ""
          }.`,
      "",
      "BILLING DETAILS",
      `Payment method: ${cardLabel}`,
    ];

    if (cardholderName) {
      lines.push(`Cardholder: ${cardholderName}`);
    }
    lines.push(`${hasExpired ? "Expired" : "Expires"}: ${props.expiryDate}`);
    if (planName) {
      lines.push(`Plan: ${planName}`);
    }
    if (nextChargeDate) {
      lines.push(
        `Next charge: ${
          nextChargeAmount
            ? `${nextChargeAmount} on ${nextChargeDate}`
            : nextChargeDate
        }`,
      );
    } else if (nextChargeAmount) {
      lines.push(`Next charge: ${nextChargeAmount}`);
    }
    lines.push("");

    const affectedSubscriptions: string[] = Array.isArray(
      props.affectedSubscriptions,
    )
      ? props.affectedSubscriptions.filter(
          (entry): entry is string =>
            typeof entry === "string" && entry.length > 0,
        )
      : [];

    if (affectedSubscriptions.length > 0) {
      lines.push("BILLED TO THIS CARD");
      for (const entry of affectedSubscriptions) {
        lines.push(`  - ${entry}`);
      }
      lines.push("");
    }

    lines.push(
      `${hasExpired ? "Add a new card" : "Update payment method"}: ${props.updatePaymentMethodUrl}`,
    );
    if (manageBillingUrl) {
      lines.push(`Review your billing settings: ${manageBillingUrl}`);
    }
    lines.push("");
    lines.push(
      hasExpired
        ? `Your next charge will fail. Until a working card is on file we can't renew your subscription${
            nextChargeDate ? ` on ${nextChargeDate}` : ""
          }, which can interrupt access for everyone on your account.`
        : `What happens if you don't update it: the charge${
            nextChargeDate ? ` on ${nextChargeDate}` : ""
          } will be declined, and after a few retries your subscription is paused - updating the card now avoids all of that.`,
    );
    lines.push("");
    lines.push(
      `We never ask for card details over email. Always add or change a payment method from your billing settings, and only after checking the link points at ${productName}.`,
    );
    lines.push("");
    lines.push(
      `Already replaced this card, or have a question about your billing? Reply to this email or reach us at ${supportEmail}.`,
    );

    return lines.join("\n");
  }
}

export default PaymentMethodExpiring;
