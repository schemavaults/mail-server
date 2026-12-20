import type { FC } from "react";
import { EmailTemplatesCatalogEntry } from "../EmailTemplatesCatalogEntry";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import { getEmailBrand } from "@/email-templates/brand";
import type {
  UpcomingRenewalEmailProps,
  UpcomingRenewalLineItem,
} from "@/email-templates/upcoming-renewal";

export class UpcomingRenewal extends EmailTemplatesCatalogEntry<UpcomingRenewalEmailProps> {
  public id = "upcoming-renewal" as const satisfies string;

  public description =
    "Advance auto-renewal notice sent before a subscription renews, the reminder many jurisdictions require for automatically renewing plans. Uses the configured brand accent gradient header (the theme's brand-blue / BRAND_PRIMARY_COLOR pair) rather than a warning palette, since a renewal is informational: a 'renews in N days' countdown pill, a renewal summary panel (plan, billing cycle, renewal date, next billing period, payment method), an optional itemised charge breakdown totalling the renewal amount, a 'Manage subscription' CTA with an optional upcoming-invoice preview link, and a cancel-before-the-renewal-date notice. Props: { planName: string, renewalDate: string, renewalAmount: string, manageBillingUrl: string, recipientName?: string, daysUntilRenewal?: number, billingInterval?: string, billingPeriodStart?: string, billingPeriodEnd?: string, paymentMethodBrand?: string, paymentMethodLast4?: string, lineItems?: Array<{ description: string, amount: string, quantity?: number }>, invoicePreviewUrl?: string, cancelUrl?: string, productName?: string, supportEmail?: string }" as const satisfies string;

  public validateProps(val: unknown): val is UpcomingRenewalEmailProps {
    if (typeof val !== "object" || !val) {
      throw new BadEmailTemplatePropsError(
        `Template '${this.id}' expected props to be an object, but got ${val === null ? "null" : typeof val}.`,
      );
    }
    const requiredStringKeys: readonly (keyof UpcomingRenewalEmailProps)[] = [
      "planName",
      "renewalDate",
      "renewalAmount",
      "manageBillingUrl",
    ];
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
    const optionalStringKeys: readonly (keyof UpcomingRenewalEmailProps)[] = [
      "recipientName",
      "billingInterval",
      "billingPeriodStart",
      "billingPeriodEnd",
      "paymentMethodBrand",
      "paymentMethodLast4",
      "invoicePreviewUrl",
      "cancelUrl",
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
      "daysUntilRenewal" in val &&
      typeof val.daysUntilRenewal !== "undefined"
    ) {
      if (typeof val.daysUntilRenewal !== "number") {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'daysUntilRenewal' to be a number when provided, but got ${typeof val.daysUntilRenewal}.`,
        );
      }
      if (!Number.isFinite(val.daysUntilRenewal)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'daysUntilRenewal' to be a finite number, but got ${val.daysUntilRenewal}.`,
        );
      }
    }
    if ("lineItems" in val && typeof val.lineItems !== "undefined") {
      if (!Array.isArray(val.lineItems)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'lineItems' to be an array when provided, but got ${typeof val.lineItems}.`,
        );
      }
      for (let i = 0; i < val.lineItems.length; i++) {
        const item: unknown = val.lineItems[i];
        if (typeof item !== "object" || !item) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected every entry of prop 'lineItems' to be an object, but entry at index ${i} is ${item === null ? "null" : typeof item}.`,
          );
        }
        for (const key of ["description", "amount"] as const) {
          if (!(key in item)) {
            throw new BadEmailTemplatePropsError(
              `Template '${this.id}' expected entry at index ${i} of prop 'lineItems' to have a '${key}' string.`,
            );
          }
          if (typeof (item as Record<string, unknown>)[key] !== "string") {
            throw new BadEmailTemplatePropsError(
              `Template '${this.id}' expected '${key}' of 'lineItems' entry at index ${i} to be a string, but got ${typeof (item as Record<string, unknown>)[key]}.`,
            );
          }
        }
        if (
          "quantity" in item &&
          typeof (item as Record<string, unknown>).quantity !== "undefined" &&
          typeof (item as Record<string, unknown>).quantity !== "number"
        ) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected optional 'quantity' of 'lineItems' entry at index ${i} to be a number when provided, but got ${typeof (item as Record<string, unknown>).quantity}.`,
          );
        }
      }
    }
    return true;
  }

  public async loadReactEmailTemplate(): Promise<
    FC<UpcomingRenewalEmailProps>
  > {
    const component = await import("@/email-templates/upcoming-renewal").then(
      (mod) => mod.default,
    );
    return component;
  }

  public async renderPlainTextVersion(
    props: UpcomingRenewalEmailProps,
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

    const safeDaysUntilRenewal: number | undefined =
      typeof props.daysUntilRenewal === "number" &&
      Number.isFinite(props.daysUntilRenewal)
        ? Math.max(0, Math.floor(props.daysUntilRenewal))
        : undefined;

    const headingText: string =
      safeDaysUntilRenewal === undefined
        ? `Your ${props.planName} plan renews on ${props.renewalDate}.`
        : safeDaysUntilRenewal === 0
          ? `Your ${props.planName} plan renews today.`
          : safeDaysUntilRenewal === 1
            ? `Your ${props.planName} plan renews tomorrow.`
            : `Your ${props.planName} plan renews in ${safeDaysUntilRenewal} days.`;

    const paymentMethod: string | undefined = (() => {
      const methodBrand: string | undefined =
        typeof props.paymentMethodBrand === "string" &&
        props.paymentMethodBrand.length > 0
          ? props.paymentMethodBrand
          : undefined;
      const last4: string | undefined =
        typeof props.paymentMethodLast4 === "string" &&
        props.paymentMethodLast4.length > 0
          ? props.paymentMethodLast4
          : undefined;
      if (methodBrand && last4) {
        return `${methodBrand} ending in ${last4}`;
      }
      if (methodBrand) {
        return methodBrand;
      }
      if (last4) {
        return `Card ending in ${last4}`;
      }
      return undefined;
    })();

    const billingPeriod: string | undefined = (() => {
      const start: string | undefined =
        typeof props.billingPeriodStart === "string" &&
        props.billingPeriodStart.length > 0
          ? props.billingPeriodStart
          : undefined;
      const end: string | undefined =
        typeof props.billingPeriodEnd === "string" &&
        props.billingPeriodEnd.length > 0
          ? props.billingPeriodEnd
          : undefined;
      if (start && end) {
        return `${start} - ${end}`;
      }
      return start ?? end;
    })();

    const lines: string[] = [
      headingText,
      "",
      `Hi ${greetingName},`,
      "",
      `This is an advance notice that your ${productName} ${props.planName} subscription renews automatically on ${props.renewalDate}. We'll charge ${props.renewalAmount}${
        paymentMethod ? ` to your ${paymentMethod}` : ""
      }. You don't need to do anything to stay subscribed.`,
      "",
      "RENEWAL SUMMARY",
      `Plan: ${props.planName}`,
    ];

    if (
      typeof props.billingInterval === "string" &&
      props.billingInterval.length > 0
    ) {
      lines.push(`Billing cycle: ${props.billingInterval}`);
    }
    lines.push(`Renewal date: ${props.renewalDate}`);
    if (billingPeriod) {
      lines.push(`Next billing period: ${billingPeriod}`);
    }
    if (paymentMethod) {
      lines.push(`Payment method: ${paymentMethod}`);
    }
    lines.push("");

    const lineItems: UpcomingRenewalLineItem[] = Array.isArray(props.lineItems)
      ? props.lineItems.filter(
          (item): item is UpcomingRenewalLineItem =>
            typeof item === "object" &&
            item !== null &&
            typeof item.description === "string" &&
            item.description.length > 0 &&
            typeof item.amount === "string",
        )
      : [];

    if (lineItems.length > 0) {
      lines.push("WHAT YOU'LL BE CHARGED FOR");
      for (const item of lineItems) {
        const quantitySuffix: string =
          typeof item.quantity === "number" && Number.isFinite(item.quantity)
            ? ` x ${item.quantity}`
            : "";
        lines.push(`  - ${item.description}${quantitySuffix}: ${item.amount}`);
      }
      lines.push("");
    }

    lines.push(`Total due ${props.renewalDate}: ${props.renewalAmount}`);
    lines.push("");
    lines.push(`Manage subscription: ${props.manageBillingUrl}`);

    if (
      typeof props.invoicePreviewUrl === "string" &&
      props.invoicePreviewUrl.length > 0
    ) {
      lines.push(`Preview the upcoming invoice: ${props.invoicePreviewUrl}`);
    }
    lines.push("");

    const cancelUrl: string | undefined =
      typeof props.cancelUrl === "string" && props.cancelUrl.length > 0
        ? props.cancelUrl
        : undefined;

    lines.push(
      `Don't want to renew? Change your plan or cancel before ${props.renewalDate} and you won't be charged. Your access continues through the end of the period you've already paid for.`,
    );
    if (cancelUrl) {
      lines.push(`Cancel your subscription: ${cancelUrl}`);
    }
    lines.push("");
    lines.push(
      `Questions about this charge, your invoice, or switching plans? Reply to this email or reach us at ${supportEmail}.`,
    );

    return lines.join("\n");
  }
}

export default UpcomingRenewal;
