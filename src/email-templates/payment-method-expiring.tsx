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

export interface PaymentMethodExpiringEmailProps {
  cardBrand: string;
  cardLast4: string;
  expiryDate: string;
  updatePaymentMethodUrl: string;
  recipientName?: string;
  cardholderName?: string;
  daysUntilExpiry?: number;
  nextChargeDate?: string;
  nextChargeAmount?: string;
  planName?: string;
  affectedSubscriptions?: string[];
  manageBillingUrl?: string;
  productName?: string;
  supportEmail?: string;
}

// Neutral palette tokens for this template. Email clients don't resolve CSS
// custom properties or oklch(), so concrete hex values are inlined here; the
// brand accent (the theme's `--schemavaults-brand-blue` / BRAND_PRIMARY_COLOR
// pair) comes from the configured brand inside the component.
//
// An expiring card is a warning the customer can still act on before anything
// breaks, so the hero and CTA use the theme's `--warning` (amber) palette —
// the same severity `trial-ending` and `usage-limit-warning` use — and escalate
// to `--destructive` (red) only once the card has actually expired, which is
// the state `payment-failed` picks up from.
const FOREGROUND = "#0b1220";
const MUTED_FOREGROUND = "#64748b";
const BORDER = "#e2e8f0";
const CARD_BG = "#ffffff";
const PAGE_BG = "#f8fafc";
const PANEL_BG = "#f1f5f9";

// Amber — mirrors theme `--warning: oklch(82% 0.189 84.429)` with its
// `--warning-foreground: oklch(41% 0.112 45.904)` as the readable text tone.
const AMBER = "#f59e0b";
const AMBER_DARK = "#b45309";
const AMBER_BG = "#fffbeb";
const AMBER_BORDER = "#fde68a";
const AMBER_FOREGROUND = "#78350f";

// Red — mirrors theme `--destructive: 0 84.2% 60.2%` (#dc2626 family).
const RED = "#ef4444";
const RED_DARK = "#b91c1c";
const RED_BG = "#fef2f2";
const RED_BORDER = "#fecaca";
const RED_FOREGROUND = "#7f1d1d";

// The payment-card plate: a dark neutral slate so it reads as a card artefact
// rather than as part of the brand chrome. `background` carries the gradient
// for clients that support it; `backgroundColor` is the Outlook fallback.
const PLATE_BG = "#1e293b";
const PLATE_BG_END = "#0f172a";
const PLATE_BORDER = "#334155";
const PLATE_MUTED = "#94a3b8";

export default function PaymentMethodExpiringEmail(
  props: PaymentMethodExpiringEmailProps,
): ReactElement {
  if (
    typeof props.cardBrand !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'cardBrand' in props for PaymentMethodExpiringEmail template!",
    );
  }
  if (
    typeof props.cardLast4 !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'cardLast4' in props for PaymentMethodExpiringEmail template!",
    );
  }
  if (
    typeof props.expiryDate !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'expiryDate' in props for PaymentMethodExpiringEmail template!",
    );
  }
  if (
    typeof props.updatePaymentMethodUrl !== "string" &&
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "Missing 'updatePaymentMethodUrl' in props for PaymentMethodExpiringEmail template!",
    );
  }

  const brand = getEmailBrand();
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
  const cardholderName: string | undefined =
    typeof props.cardholderName === "string" && props.cardholderName.length > 0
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

  const safeDaysUntilExpiry: number | undefined =
    typeof props.daysUntilExpiry === "number" &&
    Number.isFinite(props.daysUntilExpiry)
      ? Math.trunc(props.daysUntilExpiry)
      : undefined;

  // Once the card is past its expiry date the warning becomes a failure that is
  // already happening, so the whole email escalates to the destructive palette.
  const hasExpired: boolean =
    safeDaysUntilExpiry !== undefined && safeDaysUntilExpiry <= 0;

  const ACCENT = hasExpired ? RED : AMBER;
  const ACCENT_DARK = hasExpired ? RED_DARK : AMBER_DARK;
  const ACCENT_BG = hasExpired ? RED_BG : AMBER_BG;
  const ACCENT_BORDER = hasExpired ? RED_BORDER : AMBER_BORDER;
  const ACCENT_FOREGROUND = hasExpired ? RED_FOREGROUND : AMBER_FOREGROUND;

  const cardLabel = `${props.cardBrand} ending in ${props.cardLast4}`;

  const statusPill: string = hasExpired
    ? "Card expired"
    : safeDaysUntilExpiry === undefined
      ? `Expires ${props.expiryDate}`
      : safeDaysUntilExpiry === 1
        ? "Expires tomorrow"
        : `Expires in ${safeDaysUntilExpiry} days`;

  const headingText: string = hasExpired
    ? "Your card on file has expired."
    : safeDaysUntilExpiry === undefined
      ? `Your ${props.cardBrand} card expires ${props.expiryDate}.`
      : safeDaysUntilExpiry === 1
        ? `Your ${props.cardBrand} card expires tomorrow.`
        : `Your ${props.cardBrand} card expires in ${safeDaysUntilExpiry} days.`;

  const nextChargeDate: string | undefined =
    typeof props.nextChargeDate === "string" && props.nextChargeDate.length > 0
      ? props.nextChargeDate
      : undefined;
  const nextChargeAmount: string | undefined =
    typeof props.nextChargeAmount === "string" &&
    props.nextChargeAmount.length > 0
      ? props.nextChargeAmount
      : undefined;

  const affectedSubscriptions: string[] = Array.isArray(
    props.affectedSubscriptions,
  )
    ? props.affectedSubscriptions.filter(
        (entry): entry is string =>
          typeof entry === "string" && entry.length > 0,
      )
    : [];

  const metaRows: Array<[string, string]> = [["Payment method", cardLabel]];
  if (cardholderName) {
    metaRows.push(["Cardholder", cardholderName]);
  }
  metaRows.push([hasExpired ? "Expired" : "Expires", props.expiryDate]);
  if (planName) {
    metaRows.push(["Plan", planName]);
  }
  if (nextChargeDate) {
    metaRows.push([
      "Next charge",
      nextChargeAmount
        ? `${nextChargeAmount} on ${nextChargeDate}`
        : nextChargeDate,
    ]);
  } else if (nextChargeAmount) {
    metaRows.push(["Next charge", nextChargeAmount]);
  }

  const previewText: string = hasExpired
    ? `Your ${cardLabel} has expired — add a new card so your ${productName} subscription keeps running.`
    : `Your ${cardLabel} expires ${props.expiryDate}. Update it now so your ${productName} subscription keeps running.`;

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
              backgroundColor: ACCENT_DARK,
              background: `linear-gradient(135deg, ${ACCENT} 0%, ${ACCENT_DARK} 100%)`,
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
              {productName} · Payment method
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
              {statusPill}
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
              {hasExpired ? (
                <>
                  The card we have on file for your {productName} account
                  expired on <strong>{props.expiryDate}</strong>, so we can no
                  longer charge it. Add a new payment method to keep your
                  subscription active.
                </>
              ) : (
                <>
                  The card we have on file for your {productName} account
                  expires on <strong>{props.expiryDate}</strong>. Update it
                  before then and nothing else changes
                  {nextChargeDate
                    ? ` — your next charge is scheduled for ${nextChargeDate}`
                    : ""}
                  .
                </>
              )}
            </Text>
          </Section>

          {/* The card plate: a scannable restatement of exactly which payment
              method this email is about, so a customer with several cards knows
              which one to replace without opening the billing page. */}
          <Section style={{ padding: "20px 32px 0 32px" }}>
            <div
              style={{
                backgroundColor: PLATE_BG,
                background: `linear-gradient(135deg, ${PLATE_BG} 0%, ${PLATE_BG_END} 100%)`,
                border: `1px solid ${PLATE_BORDER}`,
                borderRadius: "12px",
                padding: "18px 20px",
              }}
            >
              <table
                role="presentation"
                cellPadding={0}
                cellSpacing={0}
                style={{ borderCollapse: "collapse", width: "100%" }}
              >
                <tbody>
                  <tr>
                    <td style={{ verticalAlign: "top" }}>
                      <Text
                        style={{
                          color: PLATE_MUTED,
                          fontSize: "11px",
                          fontWeight: 600,
                          letterSpacing: "0.1em",
                          margin: 0,
                          textTransform: "uppercase",
                        }}
                      >
                        {props.cardBrand}
                      </Text>
                      <Text
                        style={{
                          color: "#ffffff",
                          fontFamily:
                            "'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace",
                          fontSize: "20px",
                          fontWeight: 600,
                          letterSpacing: "0.12em",
                          margin: "8px 0 0 0",
                        }}
                      >
                        •••• •••• •••• {props.cardLast4}
                      </Text>
                      {cardholderName ? (
                        <Text
                          style={{
                            color: PLATE_MUTED,
                            fontSize: "12px",
                            letterSpacing: "0.06em",
                            margin: "10px 0 0 0",
                            textTransform: "uppercase",
                          }}
                        >
                          {cardholderName}
                        </Text>
                      ) : null}
                    </td>
                    <td
                      style={{
                        textAlign: "right",
                        verticalAlign: "top",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <Text
                        style={{
                          color: PLATE_MUTED,
                          fontSize: "11px",
                          fontWeight: 600,
                          letterSpacing: "0.1em",
                          margin: 0,
                          textTransform: "uppercase",
                        }}
                      >
                        {hasExpired ? "Expired" : "Expires"}
                      </Text>
                      <Text
                        style={{
                          color: ACCENT,
                          fontFamily:
                            "'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace",
                          fontSize: "18px",
                          fontWeight: 700,
                          letterSpacing: "0.06em",
                          margin: "8px 0 0 0",
                        }}
                      >
                        {props.expiryDate}
                      </Text>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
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
                Billing details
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

          {affectedSubscriptions.length > 0 ? (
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
                Billed to this card
              </Text>
              <table
                role="presentation"
                cellPadding={0}
                cellSpacing={0}
                style={{ borderCollapse: "collapse", width: "100%" }}
              >
                <tbody>
                  {affectedSubscriptions.map((entry, index) => (
                    <tr key={`${entry}-${index}`}>
                      <td
                        style={{
                          borderTop: `1px solid ${BORDER}`,
                          color: FOREGROUND,
                          fontSize: "14px",
                          lineHeight: "1.5",
                          padding: "10px 0",
                          verticalAlign: "top",
                        }}
                      >
                        {entry}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          ) : null}

          <Section style={{ padding: "24px 32px 8px 32px" }}>
            <Button
              href={props.updatePaymentMethodUrl}
              style={{
                backgroundColor: ACCENT_DARK,
                borderRadius: "8px",
                color: "#ffffff",
                display: "inline-block",
                fontSize: "15px",
                fontWeight: 600,
                padding: "12px 22px",
                textDecoration: "none",
              }}
            >
              {hasExpired ? "Add a new card" : "Update payment method"}
            </Button>
            {manageBillingUrl ? (
              <Text
                style={{
                  color: MUTED_FOREGROUND,
                  fontSize: "13px",
                  lineHeight: "1.55",
                  margin: "14px 0 0 0",
                }}
              >
                You can also{" "}
                <a
                  href={manageBillingUrl}
                  style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
                >
                  review your billing settings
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
                href={props.updatePaymentMethodUrl}
                style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
              >
                {props.updatePaymentMethodUrl}
              </a>
            </Text>
          </Section>

          <Section style={{ padding: "12px 32px 24px 32px" }}>
            <div
              style={{
                backgroundColor: ACCENT_BG,
                border: `1px solid ${ACCENT_BORDER}`,
                borderLeft: `4px solid ${ACCENT_DARK}`,
                borderRadius: "8px",
                padding: "12px 16px",
              }}
            >
              <Text
                style={{
                  color: ACCENT_FOREGROUND,
                  fontSize: "13px",
                  lineHeight: "1.55",
                  margin: 0,
                }}
              >
                {hasExpired ? (
                  <>
                    <strong>Your next charge will fail.</strong> Until a working
                    card is on file we can&apos;t renew your subscription
                    {nextChargeDate ? ` on ${nextChargeDate}` : ""}, which can
                    interrupt access for everyone on your account.
                  </>
                ) : (
                  <>
                    <strong>What happens if you don&apos;t update it:</strong>{" "}
                    the charge
                    {nextChargeDate ? ` on ${nextChargeDate}` : ""} will be
                    declined, and after a few retries your subscription is
                    paused — updating the card now avoids all of that.
                  </>
                )}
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
                margin: "0 0 10px 0",
              }}
            >
              We never ask for card details over email. Always add or change a
              payment method from your billing settings, and only after checking
              the link points at {productName}.
            </Text>
            <Text
              style={{
                color: MUTED_FOREGROUND,
                fontSize: "13px",
                lineHeight: "1.6",
                margin: 0,
              }}
            >
              Already replaced this card, or have a question about your billing?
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
            email because this card is the payment method on file for your
            account.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

PaymentMethodExpiringEmail.PreviewProps = {
  recipientName: "Jane Doe",
  cardholderName: "Jane Doe",
  cardBrand: "Visa",
  cardLast4: "4242",
  expiryDate: "06/2026",
  daysUntilExpiry: 21,
  updatePaymentMethodUrl: "https://example.com/account/billing/payment-method",
  manageBillingUrl: "https://example.com/account/billing",
  planName: "Pro",
  nextChargeDate: "July 4, 2026",
  nextChargeAmount: "$45.00 USD",
  affectedSubscriptions: [
    "Pro plan — monthly subscription",
    "Additional team seats × 2",
  ],
} satisfies PaymentMethodExpiringEmailProps;
