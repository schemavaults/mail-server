import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { ReactElement } from "react";
import { getEmailBrand } from "./brand";

export interface UpcomingRenewalLineItem {
  description: string;
  quantity?: number;
  amount: string;
}

export interface UpcomingRenewalEmailProps {
  recipientName?: string;
  planName: string;
  renewalDate: string;
  renewalAmount: string;
  manageBillingUrl: string;
  daysUntilRenewal?: number;
  billingInterval?: string;
  billingPeriodStart?: string;
  billingPeriodEnd?: string;
  paymentMethodBrand?: string;
  paymentMethodLast4?: string;
  lineItems?: UpcomingRenewalLineItem[];
  invoicePreviewUrl?: string;
  cancelUrl?: string;
  productName?: string;
  supportEmail?: string;
}

// Neutral palette tokens for this template. Email clients don't resolve CSS
// custom properties or oklch(), so concrete values are inlined as hex; the
// brand accent (the theme's `--schemavaults-brand-blue` / BRAND_PRIMARY_COLOR
// pair) comes from the configured brand inside the component.
//
// A renewal notice is informational rather than an alert, so this template
// deliberately uses the brand accent for its hero and CTA instead of the
// semantic warning/destructive palettes that `trial-ending` and
// `payment-failed` use.
const FOREGROUND = "#0b1220";
const MUTED_FOREGROUND = "#64748b";
const BORDER = "#e2e8f0";
const CARD_BG = "#ffffff";
const PAGE_BG = "#f8fafc";
const PANEL_BG = "#f1f5f9";
const PANEL_BORDER = "#cbd5e1";

export default function UpcomingRenewalEmail(
  props: UpcomingRenewalEmailProps,
): ReactElement {
  if (
    typeof props.planName !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'planName' in props for UpcomingRenewalEmail template!",
    );
  }
  if (
    typeof props.renewalDate !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'renewalDate' in props for UpcomingRenewalEmail template!",
    );
  }
  if (
    typeof props.renewalAmount !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'renewalAmount' in props for UpcomingRenewalEmail template!",
    );
  }
  if (
    typeof props.manageBillingUrl !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'manageBillingUrl' in props for UpcomingRenewalEmail template!",
    );
  }

  const brand = getEmailBrand();
  const BRAND_BLUE = brand.colors.accent;
  const BRAND_BLUE_DARK = brand.colors.accentDark;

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
  const billingInterval: string | undefined =
    typeof props.billingInterval === "string" &&
    props.billingInterval.length > 0
      ? props.billingInterval
      : undefined;
  const invoicePreviewUrl: string | undefined =
    typeof props.invoicePreviewUrl === "string" &&
    props.invoicePreviewUrl.length > 0
      ? props.invoicePreviewUrl
      : undefined;
  const cancelUrl: string | undefined =
    typeof props.cancelUrl === "string" && props.cancelUrl.length > 0
      ? props.cancelUrl
      : undefined;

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
      return `${start} – ${end}`;
    }
    return start ?? end;
  })();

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

  const safeDaysUntilRenewal: number | undefined =
    typeof props.daysUntilRenewal === "number" &&
    Number.isFinite(props.daysUntilRenewal)
      ? Math.max(0, Math.floor(props.daysUntilRenewal))
      : undefined;

  const countdownLabel: string =
    safeDaysUntilRenewal === undefined
      ? `Renews ${props.renewalDate}`
      : safeDaysUntilRenewal === 0
        ? "Renews today"
        : safeDaysUntilRenewal === 1
          ? "Renews tomorrow"
          : `Renews in ${safeDaysUntilRenewal} days`;

  const headingText: string =
    safeDaysUntilRenewal === undefined
      ? `Your ${props.planName} plan renews on ${props.renewalDate}.`
      : safeDaysUntilRenewal === 0
        ? `Your ${props.planName} plan renews today.`
        : safeDaysUntilRenewal === 1
          ? `Your ${props.planName} plan renews tomorrow.`
          : `Your ${props.planName} plan renews in ${safeDaysUntilRenewal} days.`;

  const previewText = `Heads up ${greetingName} — ${props.planName} renews on ${props.renewalDate} for ${props.renewalAmount}. No action needed unless you want to make a change.`;

  const metaRows: Array<[string, string]> = [["Plan", props.planName]];
  if (billingInterval) {
    metaRows.push(["Billing cycle", billingInterval]);
  }
  metaRows.push(["Renewal date", props.renewalDate]);
  if (billingPeriod) {
    metaRows.push(["Next billing period", billingPeriod]);
  }
  if (paymentMethod) {
    metaRows.push(["Payment method", paymentMethod]);
  }

  return (
    <Html>
      <Head />
      <Preview>{previewText}</Preview>
      <Body
        style={{
          backgroundColor: PAGE_BG,
          color: FOREGROUND,
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
          margin: 0,
          padding: "32px 0",
        }}
      >
        <Container
          style={{
            backgroundColor: CARD_BG,
            border: `1px solid ${BORDER}`,
            borderRadius: "12px",
            margin: "0 auto",
            maxWidth: "560px",
            overflow: "hidden",
            padding: 0,
          }}
        >
          <Section
            style={{
              background: `linear-gradient(135deg, ${BRAND_BLUE} 0%, ${BRAND_BLUE_DARK} 100%)`,
              padding: "32px 32px 28px 32px",
            }}
          >
            <Text
              style={{
                color: "#ffffff",
                fontSize: "12px",
                fontWeight: 600,
                letterSpacing: "0.08em",
                margin: 0,
                textTransform: "uppercase",
              }}
            >
              {productName} · Renewal reminder
            </Text>
            <Heading
              as="h1"
              style={{
                color: "#ffffff",
                fontSize: "26px",
                fontWeight: 700,
                lineHeight: "1.25",
                margin: "8px 0 12px 0",
              }}
            >
              {headingText}
            </Heading>
            <span
              style={{
                backgroundColor: "rgba(255, 255, 255, 0.18)",
                border: "1px solid rgba(255, 255, 255, 0.35)",
                borderRadius: "999px",
                color: "#ffffff",
                display: "inline-block",
                fontSize: "12px",
                fontWeight: 600,
                letterSpacing: "0.04em",
                padding: "4px 12px",
                textTransform: "uppercase",
              }}
            >
              {countdownLabel}
            </span>
          </Section>

          <Section style={{ padding: "28px 32px 8px 32px" }}>
            <Text
              style={{
                color: FOREGROUND,
                fontSize: "16px",
                lineHeight: "1.6",
                margin: "0 0 8px 0",
              }}
            >
              Hi {greetingName},
            </Text>
            <Text
              style={{
                color: FOREGROUND,
                fontSize: "15px",
                lineHeight: "1.6",
                margin: 0,
              }}
            >
              This is an advance notice that your {productName}{" "}
              <strong>{props.planName}</strong> subscription renews
              automatically on <strong>{props.renewalDate}</strong>. We&apos;ll
              charge <strong>{props.renewalAmount}</strong>
              {paymentMethod ? ` to your ${paymentMethod}` : ""}. You don&apos;t
              need to do anything to stay subscribed.
            </Text>
          </Section>

          <Section style={{ padding: "20px 32px 0 32px" }}>
            <div
              style={{
                backgroundColor: PANEL_BG,
                border: `1px solid ${BORDER}`,
                borderRadius: "10px",
                padding: "16px 18px",
              }}
            >
              <Text
                style={{
                  color: MUTED_FOREGROUND,
                  fontSize: "12px",
                  fontWeight: 600,
                  letterSpacing: "0.04em",
                  margin: "0 0 10px 0",
                  textTransform: "uppercase",
                }}
              >
                Renewal summary
              </Text>
              <table
                role="presentation"
                cellPadding={0}
                cellSpacing={0}
                style={{ borderCollapse: "collapse", width: "100%" }}
              >
                <tbody>
                  {metaRows.map(([label, value]) => (
                    <tr key={label}>
                      <td
                        style={{
                          color: MUTED_FOREGROUND,
                          fontSize: "13px",
                          lineHeight: "1.6",
                          padding: "4px 12px 4px 0",
                          verticalAlign: "top",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {label}
                      </td>
                      <td
                        style={{
                          color: FOREGROUND,
                          fontSize: "13px",
                          fontWeight: 500,
                          lineHeight: "1.6",
                          padding: "4px 0",
                          textAlign: "right",
                          verticalAlign: "top",
                        }}
                      >
                        {value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {lineItems.length > 0 ? (
            <Section style={{ padding: "20px 32px 0 32px" }}>
              <Text
                style={{
                  color: MUTED_FOREGROUND,
                  fontSize: "12px",
                  fontWeight: 600,
                  letterSpacing: "0.04em",
                  margin: "0 0 8px 0",
                  textTransform: "uppercase",
                }}
              >
                What you&apos;ll be charged for
              </Text>
              <table
                role="presentation"
                cellPadding={0}
                cellSpacing={0}
                style={{ borderCollapse: "collapse", width: "100%" }}
              >
                <tbody>
                  {lineItems.map((item, index) => (
                    <tr key={`${item.description}-${index}`}>
                      <td
                        style={{
                          borderTop: `1px solid ${BORDER}`,
                          color: FOREGROUND,
                          fontSize: "14px",
                          lineHeight: "1.5",
                          padding: "10px 12px 10px 0",
                          verticalAlign: "top",
                        }}
                      >
                        {item.description}
                        {typeof item.quantity === "number" &&
                        Number.isFinite(item.quantity) ? (
                          <span
                            style={{
                              color: MUTED_FOREGROUND,
                              fontSize: "13px",
                            }}
                          >
                            {" "}
                            × {item.quantity}
                          </span>
                        ) : null}
                      </td>
                      <td
                        style={{
                          borderTop: `1px solid ${BORDER}`,
                          color: FOREGROUND,
                          fontSize: "14px",
                          fontWeight: 500,
                          lineHeight: "1.5",
                          padding: "10px 0",
                          textAlign: "right",
                          verticalAlign: "top",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.amount}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td
                      style={{
                        borderTop: `2px solid ${PANEL_BORDER}`,
                        color: FOREGROUND,
                        fontSize: "14px",
                        fontWeight: 600,
                        lineHeight: "1.5",
                        padding: "10px 12px 0 0",
                        verticalAlign: "top",
                      }}
                    >
                      Total due {props.renewalDate}
                    </td>
                    <td
                      style={{
                        borderTop: `2px solid ${PANEL_BORDER}`,
                        color: BRAND_BLUE_DARK,
                        fontSize: "16px",
                        fontWeight: 700,
                        lineHeight: "1.5",
                        padding: "10px 0 0 0",
                        textAlign: "right",
                        verticalAlign: "top",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {props.renewalAmount}
                    </td>
                  </tr>
                </tbody>
              </table>
            </Section>
          ) : null}

          <Section style={{ padding: "24px 32px 8px 32px" }}>
            <Button
              href={props.manageBillingUrl}
              style={{
                backgroundColor: BRAND_BLUE_DARK,
                borderRadius: "8px",
                color: "#ffffff",
                display: "inline-block",
                fontSize: "15px",
                fontWeight: 600,
                padding: "12px 22px",
                textDecoration: "none",
              }}
            >
              Manage subscription
            </Button>
            {invoicePreviewUrl ? (
              <Text
                style={{
                  color: MUTED_FOREGROUND,
                  fontSize: "13px",
                  lineHeight: "1.55",
                  margin: "14px 0 0 0",
                }}
              >
                Want the details first?{" "}
                <a
                  href={invoicePreviewUrl}
                  style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
                >
                  Preview the upcoming invoice
                </a>
                .
              </Text>
            ) : null}
          </Section>

          <Section style={{ padding: "8px 32px 8px 32px" }}>
            <Text
              style={{
                color: MUTED_FOREGROUND,
                fontSize: "12px",
                lineHeight: "1.55",
                margin: 0,
                wordBreak: "break-all",
              }}
            >
              Or copy this link into your browser:{" "}
              <a
                href={props.manageBillingUrl}
                style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
              >
                {props.manageBillingUrl}
              </a>
            </Text>
          </Section>

          <Section style={{ padding: "12px 32px 24px 32px" }}>
            <div
              style={{
                backgroundColor: PANEL_BG,
                border: `1px solid ${BORDER}`,
                borderLeft: `4px solid ${BRAND_BLUE_DARK}`,
                borderRadius: "8px",
                padding: "12px 16px",
              }}
            >
              <Text
                style={{
                  color: FOREGROUND,
                  fontSize: "13px",
                  lineHeight: "1.55",
                  margin: 0,
                }}
              >
                Don&apos;t want to renew? Change your plan or cancel before{" "}
                <strong>{props.renewalDate}</strong> and you won&apos;t be
                charged
                {cancelUrl ? (
                  <>
                    {" — "}
                    <a
                      href={cancelUrl}
                      style={{
                        color: BRAND_BLUE_DARK,
                        textDecoration: "none",
                      }}
                    >
                      cancel your subscription
                    </a>
                  </>
                ) : null}
                . Your access continues through the end of the period
                you&apos;ve already paid for.
              </Text>
            </div>
          </Section>

          <Hr style={{ borderColor: BORDER, margin: "0 32px" }} />

          <Section style={{ padding: "20px 32px 28px 32px" }}>
            <Text
              style={{
                color: MUTED_FOREGROUND,
                fontSize: "13px",
                lineHeight: "1.6",
                margin: 0,
              }}
            >
              Questions about this charge, your invoice, or switching plans?
              Reply to this email or reach us at{" "}
              <a
                href={`mailto:${supportEmail}`}
                style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
              >
                {supportEmail}
              </a>
              .
            </Text>
          </Section>
        </Container>

        <Container style={{ margin: "16px auto 0 auto", maxWidth: "560px" }}>
          <Text
            style={{
              color: MUTED_FOREGROUND,
              fontSize: "12px",
              lineHeight: "1.5",
              margin: 0,
              textAlign: "center",
            }}
          >
            © {new Date().getFullYear()} {productName}. You are receiving this
            email because you have an active subscription that renews
            automatically.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

UpcomingRenewalEmail.PreviewProps = {
  recipientName: "Jane Doe",
  planName: "Pro",
  renewalDate: "June 4, 2026",
  renewalAmount: "$45.00 USD",
  manageBillingUrl: "https://example.com/account/billing",
  daysUntilRenewal: 7,
  billingInterval: "Monthly",
  billingPeriodStart: "June 4, 2026",
  billingPeriodEnd: "July 3, 2026",
  paymentMethodBrand: "Visa",
  paymentMethodLast4: "4242",
  lineItems: [
    {
      description: "Pro plan — monthly subscription",
      quantity: 1,
      amount: "$29.00",
    },
    {
      description: "Additional team seats",
      quantity: 2,
      amount: "$16.00",
    },
  ],
  invoicePreviewUrl: "https://example.com/account/billing/upcoming-invoice",
  cancelUrl: "https://example.com/account/billing/cancel",
} satisfies UpcomingRenewalEmailProps;
