import type { FC } from "react";
import { EmailTemplatesCatalogEntry } from "../EmailTemplatesCatalogEntry";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import { getEmailBrand } from "@/email-templates/brand";
import type {
  SubscriptionRenewalLineItem,
  SubscriptionRenewalReminderEmailProps,
} from "@/email-templates/subscription-renewal-reminder";

export class SubscriptionRenewalReminder extends EmailTemplatesCatalogEntry<SubscriptionRenewalReminderEmailProps> {
  public id = "subscription-renewal-reminder" as const satisfies string;

  public description =
    "Advance notice of an upcoming automatic subscription renewal — the dunning-prevention email sent a week or so before the card is charged (and the advance-renewal notice required by EU and several US auto-renewal laws). Uses the configured brand accent gradient header with a 'renews in N days' countdown pill beside the amount due, a metadata table (plan, billing cycle, seats, renewal date, amount, payment method with expiry), an amber `--warning`-toned callout when the stored card expires on or before the renewal, an itemized breakdown with subtotal/tax and a highlighted total due, an optional 'changed since your last renewal' panel, a primary billing-portal CTA, and optional upcoming-invoice and cancel links. Props: { renewsAt: string, amountDue: string, manageBillingUrl: string, recipientName?: string, planName?: string, billingInterval?: string, daysUntilRenewal?: number, seatCount?: number, paymentMethodBrand?: string, paymentMethodLast4?: string, paymentMethodExpiresAt?: string, paymentMethodExpiringSoon?: boolean, lineItems?: Array<{ description: string, amount: string, quantity?: number, unitPrice?: string }>, subtotal?: string, tax?: string, invoiceUrl?: string, cancelUrl?: string, changesSinceLastRenewal?: string[], productName?: string, supportEmail?: string }" as const satisfies string;

  public validateProps(
    val: unknown,
  ): val is SubscriptionRenewalReminderEmailProps {
    if (typeof val !== "object" || !val) {
      throw new BadEmailTemplatePropsError(
        `Template '${this.id}' expected props to be an object, but got ${val === null ? "null" : typeof val}.`,
      );
    }
    const record = val as Record<string, unknown>;

    const requiredStringKeys: readonly (keyof SubscriptionRenewalReminderEmailProps)[] =
      ["renewsAt", "amountDue", "manageBillingUrl"];
    for (const key of requiredStringKeys) {
      if (!(key in record)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' is missing required prop '${key}' (expected string).`,
        );
      }
      if (typeof record[key] !== "string") {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected prop '${key}' to be a string, but got ${typeof record[key]}.`,
        );
      }
    }

    const optionalStringKeys: readonly (keyof SubscriptionRenewalReminderEmailProps)[] =
      [
        "recipientName",
        "planName",
        "billingInterval",
        "paymentMethodBrand",
        "paymentMethodLast4",
        "paymentMethodExpiresAt",
        "subtotal",
        "tax",
        "invoiceUrl",
        "cancelUrl",
        "productName",
        "supportEmail",
      ];
    for (const key of optionalStringKeys) {
      if (
        key in record &&
        typeof record[key] !== "undefined" &&
        typeof record[key] !== "string"
      ) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop '${key}' to be a string when provided, but got ${typeof record[key]}.`,
        );
      }
    }

    const optionalNumberKeys: readonly (keyof SubscriptionRenewalReminderEmailProps)[] =
      ["daysUntilRenewal", "seatCount"];
    for (const key of optionalNumberKeys) {
      if (key in record && typeof record[key] !== "undefined") {
        if (typeof record[key] !== "number") {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected optional prop '${key}' to be a number when provided, but got ${typeof record[key]}.`,
          );
        }
        if (!Number.isFinite(record[key] as number)) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected optional prop '${key}' to be a finite number, but got ${record[key]}.`,
          );
        }
      }
    }

    if (
      "paymentMethodExpiringSoon" in record &&
      typeof record.paymentMethodExpiringSoon !== "undefined" &&
      typeof record.paymentMethodExpiringSoon !== "boolean"
    ) {
      throw new BadEmailTemplatePropsError(
        `Template '${this.id}' expected optional prop 'paymentMethodExpiringSoon' to be a boolean when provided, but got ${typeof record.paymentMethodExpiringSoon}.`,
      );
    }

    if ("lineItems" in record && typeof record.lineItems !== "undefined") {
      const items = record.lineItems;
      if (!Array.isArray(items)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'lineItems' to be an array when provided, but got ${typeof items}.`,
        );
      }
      items.forEach((item, idx) => {
        if (typeof item !== "object" || item === null) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected 'lineItems[${idx}]' to be an object, but got ${item === null ? "null" : typeof item}.`,
          );
        }
        const lineItem = item as Record<string, unknown>;
        for (const k of ["description", "amount"] as const) {
          if (typeof lineItem[k] !== "string") {
            throw new BadEmailTemplatePropsError(
              `Template '${this.id}' expected 'lineItems[${idx}].${k}' to be a string, but got ${typeof lineItem[k]}.`,
            );
          }
        }
        if (
          typeof lineItem.quantity !== "undefined" &&
          typeof lineItem.quantity !== "number"
        ) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected optional 'lineItems[${idx}].quantity' to be a number when provided, but got ${typeof lineItem.quantity}.`,
          );
        }
        if (
          typeof lineItem.unitPrice !== "undefined" &&
          typeof lineItem.unitPrice !== "string"
        ) {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected optional 'lineItems[${idx}].unitPrice' to be a string when provided, but got ${typeof lineItem.unitPrice}.`,
          );
        }
      });
    }

    if (
      "changesSinceLastRenewal" in record &&
      typeof record.changesSinceLastRenewal !== "undefined"
    ) {
      const changes = record.changesSinceLastRenewal;
      if (!Array.isArray(changes)) {
        throw new BadEmailTemplatePropsError(
          `Template '${this.id}' expected optional prop 'changesSinceLastRenewal' to be an array of strings when provided, but got ${typeof changes}.`,
        );
      }
      for (let i = 0; i < changes.length; i++) {
        if (typeof changes[i] !== "string") {
          throw new BadEmailTemplatePropsError(
            `Template '${this.id}' expected every entry of prop 'changesSinceLastRenewal' to be a string, but entry at index ${i} is ${typeof changes[i]}.`,
          );
        }
      }
    }

    return true;
  }

  public async loadReactEmailTemplate(): Promise<
    FC<SubscriptionRenewalReminderEmailProps>
  > {
    const component = await import(
      "@/email-templates/subscription-renewal-reminder"
    ).then((mod) => mod.default);
    return component;
  }

  public async renderPlainTextVersion(
    props: SubscriptionRenewalReminderEmailProps,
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
    const planName: string =
      typeof props.planName === "string" && props.planName.length > 0
        ? props.planName
        : "subscription";
    const paymentMethodBrand: string | undefined =
      typeof props.paymentMethodBrand === "string" &&
      props.paymentMethodBrand.length > 0
        ? props.paymentMethodBrand
        : undefined;
    const paymentMethodLast4: string | undefined =
      typeof props.paymentMethodLast4 === "string" &&
      props.paymentMethodLast4.length > 0
        ? props.paymentMethodLast4
        : undefined;
    const paymentMethodExpiresAt: string | undefined =
      typeof props.paymentMethodExpiresAt === "string" &&
      props.paymentMethodExpiresAt.length > 0
        ? props.paymentMethodExpiresAt
        : undefined;
    const paymentMethodLabel: string | undefined =
      paymentMethodBrand && paymentMethodLast4
        ? `${paymentMethodBrand} **** ${paymentMethodLast4}`
        : paymentMethodLast4
          ? `Card **** ${paymentMethodLast4}`
          : paymentMethodBrand;
    const daysUntilRenewal: number | undefined =
      typeof props.daysUntilRenewal === "number" &&
      Number.isFinite(props.daysUntilRenewal)
        ? Math.max(0, Math.floor(props.daysUntilRenewal))
        : undefined;
    const seatCount: number | undefined =
      typeof props.seatCount === "number" &&
      Number.isFinite(props.seatCount) &&
      props.seatCount > 0
        ? Math.floor(props.seatCount)
        : undefined;

    const headingText: string =
      daysUntilRenewal === undefined
        ? `Your ${productName} ${planName} renews on ${props.renewsAt}.`
        : daysUntilRenewal === 0
          ? `Your ${productName} ${planName} renews today.`
          : daysUntilRenewal === 1
            ? `Your ${productName} ${planName} renews tomorrow.`
            : `Your ${productName} ${planName} renews in ${daysUntilRenewal} days.`;

    const lines: string[] = [
      headingText,
      "",
      `Hi ${greetingName},`,
      "",
      `This is a heads-up that your ${productName} ${planName} renews automatically on ${props.renewsAt}, when ${props.amountDue} will be charged to ${
        paymentMethodLabel
          ? `your ${paymentMethodLabel}`
          : "your payment method on file"
      }. No action is needed if you'd like to keep going.`,
      "",
      `Plan: ${planName}`,
    ];

    if (
      typeof props.billingInterval === "string" &&
      props.billingInterval.length > 0
    ) {
      lines.push(`Billing cycle: ${props.billingInterval}`);
    }
    if (seatCount !== undefined) {
      lines.push(`Seats: ${seatCount === 1 ? "1 seat" : `${seatCount} seats`}`);
    }
    lines.push(`Renews on: ${props.renewsAt}`);
    lines.push(`Amount due: ${props.amountDue}`);
    if (paymentMethodLabel) {
      lines.push(
        `Payment method: ${paymentMethodLabel}${
          paymentMethodExpiresAt ? ` (expires ${paymentMethodExpiresAt})` : ""
        }`,
      );
    }
    lines.push("");

    if (props.paymentMethodExpiringSoon === true) {
      lines.push("ACTION NEEDED - PAYMENT METHOD EXPIRING");
      lines.push(
        `${paymentMethodLabel ?? "Your card on file"}${
          paymentMethodExpiresAt ? ` expires ${paymentMethodExpiresAt}` : " expires"
        } on or before this renewal, so the charge is likely to fail. Update your payment method to avoid an interruption: ${props.manageBillingUrl}`,
      );
      lines.push("");
    }

    const lineItems: SubscriptionRenewalLineItem[] = Array.isArray(
      props.lineItems,
    )
      ? props.lineItems.filter(
          (item): item is SubscriptionRenewalLineItem =>
            typeof item === "object" &&
            item !== null &&
            typeof item.description === "string" &&
            typeof item.amount === "string",
        )
      : [];

    if (lineItems.length > 0) {
      lines.push("What you'll be charged for:");
      for (const item of lineItems) {
        const detail: string[] = [];
        if (typeof item.quantity === "number") {
          detail.push(`Qty ${item.quantity}`);
        }
        if (typeof item.unitPrice === "string") {
          detail.push(`${item.unitPrice} each`);
        }
        lines.push(
          `  - ${item.description}${
            detail.length > 0 ? ` (${detail.join(", ")})` : ""
          }: ${item.amount}`,
        );
      }
      if (typeof props.subtotal === "string" && props.subtotal.length > 0) {
        lines.push(`  Subtotal: ${props.subtotal}`);
      }
      if (typeof props.tax === "string" && props.tax.length > 0) {
        lines.push(`  Tax: ${props.tax}`);
      }
      lines.push(`  Total due ${props.renewsAt}: ${props.amountDue}`);
      lines.push("");
    }

    const changesSinceLastRenewal: string[] = Array.isArray(
      props.changesSinceLastRenewal,
    )
      ? props.changesSinceLastRenewal.filter(
          (item): item is string => typeof item === "string" && item.length > 0,
        )
      : [];

    if (changesSinceLastRenewal.length > 0) {
      lines.push("Changed since your last renewal:");
      for (const change of changesSinceLastRenewal) {
        lines.push(`  - ${change}`);
      }
      lines.push("");
    }

    lines.push(`Manage subscription: ${props.manageBillingUrl}`);
    if (typeof props.invoiceUrl === "string" && props.invoiceUrl.length > 0) {
      lines.push(`Preview the upcoming invoice: ${props.invoiceUrl}`);
    }
    lines.push("");

    if (typeof props.cancelUrl === "string" && props.cancelUrl.length > 0) {
      lines.push(
        `Not planning to continue? You can cancel your subscription any time before ${props.renewsAt} and you won't be charged again: ${props.cancelUrl}`,
      );
      lines.push("");
    }

    lines.push(
      `Questions about this charge, your plan, or an invoice you need for accounting? Reply to this email or reach us at ${supportEmail}.`,
    );
    lines.push("");
    lines.push(
      `You are receiving this advance notice because your ${productName} subscription renews automatically.`,
    );

    return lines.join("\n");
  }
}

export default SubscriptionRenewalReminder;
