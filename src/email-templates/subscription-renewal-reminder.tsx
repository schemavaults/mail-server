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

export interface SubscriptionRenewalLineItem {
  description: string;
  quantity?: number;
  unitPrice?: string;
  amount: string;
}

export interface SubscriptionRenewalReminderEmailProps {
  recipientName?: string;
  /** Human-readable date the subscription renews, e.g. "Jun 4, 2026". */
  renewsAt: string;
  /** Formatted total that will be charged, e.g. "$45.00 USD". */
  amountDue: string;
  /** Billing portal / subscription settings URL. */
  manageBillingUrl: string;
  planName?: string;
  /** e.g. "Monthly", "Annual", "every 3 months". */
  billingInterval?: string;
  daysUntilRenewal?: number;
  seatCount?: number;
  paymentMethodBrand?: string;
  paymentMethodLast4?: string;
  /** Card expiry as shown on the billing profile, e.g. "07/2026". */
  paymentMethodExpiresAt?: string;
  /** Set when the stored payment method expires on/before the renewal date. */
  paymentMethodExpiringSoon?: boolean;
  lineItems?: SubscriptionRenewalLineItem[];
  subtotal?: string;
  tax?: string;
  /** Link to the upcoming/draft invoice. */
  invoiceUrl?: string;
  /** Link to cancel before the renewal charge. */
  cancelUrl?: string;
  /** Plan/seat/add-on changes applied since the last renewal. */
  changesSinceLastRenewal?: string[];
  productName?: string;
  supportEmail?: string;
}

// Neutral palette and semantic status colors for this template. Email clients
// don't resolve CSS custom properties or oklch(), so the values are inlined as
// hex; the gradient header and link colors come from the configured brand
// accent so the email stays white-labellable.
// AMBER values approximate the theme's `--warning` / `--warning-foreground`
// oklch token pair, used only for the expiring-payment-method callout.
const FOREGROUND = "#0b1220";
const MUTED_FOREGROUND = "#64748b";
const BORDER = "#e2e8f0";
const CARD_BG = "#ffffff";
const PAGE_BG = "#f8fafc";
const PANEL_BG = "#f1f5f9";
const AMBER_DARK = "#b45309";
const AMBER_BG = "#fffbeb";
const AMBER_BORDER = "#fde68a";
const AMBER_FOREGROUND = "#78350f";

export default function SubscriptionRenewalReminderEmail(
  props: SubscriptionRenewalReminderEmailProps,
): ReactElement {
  if (
    typeof props.renewsAt !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'renewsAt' in props for SubscriptionRenewalReminderEmail template!",
    );
  }
  if (
    typeof props.amountDue !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'amountDue' in props for SubscriptionRenewalReminderEmail template!",
    );
  }
  if (
    typeof props.manageBillingUrl !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'manageBillingUrl' in props for SubscriptionRenewalReminderEmail template!",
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
  const planName: string =
    typeof props.planName === "string" && props.planName.length > 0
      ? props.planName
      : "subscription";
  const billingInterval: string | undefined =
    typeof props.billingInterval === "string" &&
    props.billingInterval.length > 0
      ? props.billingInterval
      : undefined;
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
  const paymentMethodExpiringSoon: boolean =
    props.paymentMethodExpiringSoon === true;
  const subtotal: string | undefined =
    typeof props.subtotal === "string" && props.subtotal.length > 0
      ? props.subtotal
      : undefined;
  const tax: string | undefined =
    typeof props.tax === "string" && props.tax.length > 0
      ? props.tax
      : undefined;
  const invoiceUrl: string | undefined =
    typeof props.invoiceUrl === "string" && props.invoiceUrl.length > 0
      ? props.invoiceUrl
      : undefined;
  const cancelUrl: string | undefined =
    typeof props.cancelUrl === "string" && props.cancelUrl.length > 0
      ? props.cancelUrl
      : undefined;
  const seatCount: number | undefined =
    typeof props.seatCount === "number" &&
    Number.isFinite(props.seatCount) &&
    props.seatCount > 0
      ? Math.floor(props.seatCount)
      : undefined;
  const daysUntilRenewal: number | undefined =
    typeof props.daysUntilRenewal === "number" &&
    Number.isFinite(props.daysUntilRenewal)
      ? Math.max(0, Math.floor(props.daysUntilRenewal))
      : undefined;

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
  const changesSinceLastRenewal: string[] = Array.isArray(
    props.changesSinceLastRenewal,
  )
    ? props.changesSinceLastRenewal.filter(
        (item): item is string => typeof item === "string" && item.length > 0,
      )
    : [];

  const paymentMethodLabel: string | undefined =
    paymentMethodBrand && paymentMethodLast4
      ? `${paymentMethodBrand} •••• ${paymentMethodLast4}`
      : paymentMethodLast4
        ? `Card •••• ${paymentMethodLast4}`
        : paymentMethodBrand;

  const countdownLabel: string =
    daysUntilRenewal === undefined
      ? `Renews ${props.renewsAt}`
      : daysUntilRenewal === 0
        ? "Renews today"
        : daysUntilRenewal === 1
          ? "Renews tomorrow"
          : `Renews in ${daysUntilRenewal} days`;

  const headingText: string =
    daysUntilRenewal === undefined
      ? `Your ${productName} ${planName} renews on ${props.renewsAt}.`
      : daysUntilRenewal === 0
        ? `Your ${productName} ${planName} renews today.`
        : daysUntilRenewal === 1
          ? `Your ${productName} ${planName} renews tomorrow.`
          : `Your ${productName} ${planName} renews in ${daysUntilRenewal} days.`;

  const previewText = `${headingText} ${props.amountDue} will be charged on ${props.renewsAt}. No action needed to continue.`;

  const metaRows: Array<[string, string]> = [["Plan", planName]];
  if (billingInterval) {
    metaRows.push(["Billing cycle", billingInterval]);
  }
  if (seatCount !== undefined) {
    metaRows.push(["Seats", seatCount === 1 ? "1 seat" : `${seatCount} seats`]);
  }
  metaRows.push(["Renews on", props.renewsAt]);
  metaRows.push(["Amount due", props.amountDue]);
  if (paymentMethodLabel) {
    metaRows.push([
      "Payment method",
      paymentMethodExpiresAt
        ? `${paymentMethodLabel} (expires ${paymentMethodExpiresAt})`
        : paymentMethodLabel,
    ]);
  }

  const totalRows: Array<[string, string]> = [];
  if (subtotal) {
    totalRows.push(["Subtotal", subtotal]);
  }
  if (tax) {
    totalRows.push(["Tax", tax]);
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
                margin: "8px 0 14px 0",
              }}
            >
              {headingText}
            </Heading>
            <table
              role="presentation"
              cellPadding={0}
              cellSpacing={0}
              style={{ borderCollapse: "collapse" }}
            >
              <tbody>
                <tr>
                  <td style={{ paddingRight: "8px", verticalAlign: "middle" }}>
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
                  </td>
                  <td style={{ verticalAlign: "middle" }}>
                    <span
                      style={{
                        backgroundColor: "#ffffff",
                        borderRadius: "999px",
                        color: BRAND_BLUE_DARK,
                        display: "inline-block",
                        fontSize: "13px",
                        fontWeight: 700,
                        padding: "4px 12px",
                      }}
                    >
                      {props.amountDue}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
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
              This is a heads-up that your {productName} {planName} renews
              automatically on <strong>{props.renewsAt}</strong>, when{" "}
              <strong>{props.amountDue}</strong>
              {paymentMethodLabel ? ` will be charged to your ${paymentMethodLabel}` : " will be charged to your payment method on file"}
              . <strong>No action is needed</strong> if you'd like to keep
              going.
            </Text>
          </Section>

          <Section style={{ padding: "16px 32px 8px 32px" }}>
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
                        verticalAlign: "top",
                      }}
                    >
                      {value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          {paymentMethodExpiringSoon ? (
            <Section style={{ padding: "16px 32px 0 32px" }}>
              <div
                style={{
                  backgroundColor: AMBER_BG,
                  border: `1px solid ${AMBER_BORDER}`,
                  borderLeft: `4px solid ${AMBER_DARK}`,
                  borderRadius: "8px",
                  padding: "14px 16px",
                }}
              >
                <Text
                  style={{
                    color: AMBER_FOREGROUND,
                    fontSize: "12px",
                    fontWeight: 600,
                    letterSpacing: "0.04em",
                    margin: "0 0 6px 0",
                    textTransform: "uppercase",
                  }}
                >
                  Action needed · payment method expiring
                </Text>
                <Text
                  style={{
                    color: FOREGROUND,
                    fontSize: "14px",
                    lineHeight: "1.55",
                    margin: 0,
                  }}
                >
                  {paymentMethodLabel ?? "Your card on file"}
                  {paymentMethodExpiresAt
                    ? ` expires ${paymentMethodExpiresAt}`
                    : " expires"}{" "}
                  on or before this renewal, so the charge is likely to fail.{" "}
                  <a
                    href={props.manageBillingUrl}
                    style={{ color: AMBER_DARK, fontWeight: 600, textDecoration: "none" }}
                  >
                    Update your payment method
                  </a>{" "}
                  to avoid an interruption.
                </Text>
              </div>
            </Section>
          ) : null}

          {lineItems.length > 0 ? (
            <Section style={{ padding: "20px 32px 0 32px" }}>
              <Text
                style={{
                  color: MUTED_FOREGROUND,
                  fontSize: "12px",
                  fontWeight: 600,
                  letterSpacing: "0.06em",
                  margin: "0 0 8px 0",
                  textTransform: "uppercase",
                }}
              >
                What you'll be charged for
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
                          fontSize: "13px",
                          lineHeight: "1.5",
                          padding: "10px 12px 10px 0",
                          verticalAlign: "top",
                        }}
                      >
                        {item.description}
                        {typeof item.quantity === "number" ||
                        typeof item.unitPrice === "string" ? (
                          <span
                            style={{
                              color: MUTED_FOREGROUND,
                              display: "block",
                              fontSize: "12px",
                              lineHeight: "1.5",
                            }}
                          >
                            {typeof item.quantity === "number"
                              ? `Qty ${item.quantity}`
                              : null}
                            {typeof item.quantity === "number" &&
                            typeof item.unitPrice === "string"
                              ? " · "
                              : null}
                            {typeof item.unitPrice === "string"
                              ? `${item.unitPrice} each`
                              : null}
                          </span>
                        ) : null}
                      </td>
                      <td
                        style={{
                          borderTop: `1px solid ${BORDER}`,
                          color: FOREGROUND,
                          fontSize: "13px",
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
                  {totalRows.map(([label, value]) => (
                    <tr key={label}>
                      <td
                        style={{
                          borderTop: `1px solid ${BORDER}`,
                          color: MUTED_FOREGROUND,
                          fontSize: "13px",
                          lineHeight: "1.5",
                          padding: "8px 12px 8px 0",
                          textAlign: "right",
                        }}
                      >
                        {label}
                      </td>
                      <td
                        style={{
                          borderTop: `1px solid ${BORDER}`,
                          color: FOREGROUND,
                          fontSize: "13px",
                          lineHeight: "1.5",
                          padding: "8px 0",
                          textAlign: "right",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {value}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td
                      style={{
                        borderTop: `2px solid ${BORDER}`,
                        color: FOREGROUND,
                        fontSize: "14px",
                        fontWeight: 700,
                        lineHeight: "1.5",
                        padding: "10px 12px 0 0",
                        textAlign: "right",
                      }}
                    >
                      Total due {props.renewsAt}
                    </td>
                    <td
                      style={{
                        borderTop: `2px solid ${BORDER}`,
                        color: BRAND_BLUE_DARK,
                        fontSize: "16px",
                        fontWeight: 700,
                        lineHeight: "1.5",
                        padding: "10px 0 0 0",
                        textAlign: "right",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {props.amountDue}
                    </td>
                  </tr>
                </tbody>
              </table>
            </Section>
          ) : null}

          {changesSinceLastRenewal.length > 0 ? (
            <Section style={{ padding: "20px 32px 0 32px" }}>
              <div
                style={{
                  backgroundColor: PANEL_BG,
                  border: `1px solid ${BORDER}`,
                  borderRadius: "8px",
                  padding: "14px 16px",
                }}
              >
                <Text
                  style={{
                    color: MUTED_FOREGROUND,
                    fontSize: "12px",
                    fontWeight: 600,
                    letterSpacing: "0.04em",
                    margin: "0 0 6px 0",
                    textTransform: "uppercase",
                  }}
                >
                  Changed since your last renewal
                </Text>
                <ul
                  style={{
                    color: FOREGROUND,
                    fontSize: "14px",
                    lineHeight: "1.55",
                    margin: 0,
                    paddingLeft: "20px",
                  }}
                >
                  {changesSinceLastRenewal.map((change) => (
                    <li key={change} style={{ margin: "2px 0" }}>
                      {change}
                    </li>
                  ))}
                </ul>
              </div>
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
            {invoiceUrl ? (
              <Text
                style={{
                  color: MUTED_FOREGROUND,
                  fontSize: "13px",
                  lineHeight: "1.6",
                  margin: "14px 0 0 0",
                }}
              >
                Want the details first?{" "}
                <a
                  href={invoiceUrl}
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

          {cancelUrl ? (
            <Section style={{ padding: "12px 32px 24px 32px" }}>
              <div
                style={{
                  backgroundColor: PANEL_BG,
                  border: `1px solid ${BORDER}`,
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
                  Not planning to continue? You can{" "}
                  <a
                    href={cancelUrl}
                    style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
                  >
                    cancel your subscription
                  </a>{" "}
                  any time before {props.renewsAt} and you won't be charged
                  again.
                </Text>
              </div>
            </Section>
          ) : null}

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
              Questions about this charge, your plan, or an invoice you need for
              accounting? Reply to this email or reach us at{" "}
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
            advance notice because your {productName} subscription renews
            automatically.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

SubscriptionRenewalReminderEmail.PreviewProps = {
  recipientName: "Jane Doe",
  renewsAt: "Jun 4, 2026",
  amountDue: "$45.00 USD",
  manageBillingUrl: "https://example.com/account/billing",
  planName: "Pro",
  billingInterval: "Monthly",
  daysUntilRenewal: 7,
  seatCount: 3,
  paymentMethodBrand: "Visa",
  paymentMethodLast4: "4242",
  paymentMethodExpiresAt: "06/2026",
  paymentMethodExpiringSoon: true,
  lineItems: [
    {
      description: "Pro plan — Monthly subscription",
      quantity: 1,
      unitPrice: "$29.00",
      amount: "$29.00",
    },
    {
      description: "Additional team seats",
      quantity: 2,
      unitPrice: "$8.00",
      amount: "$16.00",
    },
  ],
  subtotal: "$45.00",
  tax: "$0.00",
  invoiceUrl: "https://example.com/account/billing/invoices/upcoming",
  cancelUrl: "https://example.com/account/billing/cancel",
  changesSinceLastRenewal: [
    "2 team seats added on May 18, 2026",
    "Upgraded from Starter to Pro on May 2, 2026",
  ],
} satisfies SubscriptionRenewalReminderEmailProps;
