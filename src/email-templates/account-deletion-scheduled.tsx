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

export interface AccountDeletionItemEntry {
  /** Name of a dataset that will be erased, e.g. "Schemas". */
  label: string;
  /** Optional detail for the dataset, e.g. "412 records · permanent". */
  detail?: string;
}

export interface AccountDeletionScheduledEmailProps {
  /** Account-scoped URL that stops the deletion and restores the account. */
  cancelDeletionUrl: string;
  /** Human-readable date/time the account is erased at, e.g. "Dec 26, 2026 09:00 UTC". */
  deletionDate: string;
  recipientName?: string;
  /** Address of the account being deleted, shown so the recipient can confirm which one. */
  accountEmail?: string;
  /** Organization/workspace the account belongs to, when applicable. */
  organizationName?: string;
  /** Opaque identifier of the deletion request, shown for support requests. */
  requestId?: string;
  /** Human-readable timestamp the deletion was requested at. */
  requestedAt?: string;
  /** Address that requested the deletion (may be an admin, not the recipient). */
  requestedByEmail?: string;
  /** IP address the deletion request came from. */
  requestedByIpAddress?: string;
  /** Length of the cancellation window in days, e.g. 14. */
  gracePeriodDays?: number;
  /** Days left before the deletion runs; drives the countdown badge. */
  daysRemaining?: number;
  /** Link to download an account data export before the data is erased. */
  dataExportUrl?: string;
  /** Datasets that will be permanently erased. */
  deletedItems?: AccountDeletionItemEntry[];
  /** Note about records retained after deletion for legal/accounting reasons. */
  legalRetentionNote?: string;
  /** Link to a help-center page about account deletion. */
  helpUrl?: string;
  productName?: string;
  supportEmail?: string;
}

// Neutral palette tokens. Email clients don't resolve CSS custom properties
// or oklch(), so concrete hex values are inlined here; the brand accent
// colors come from the configured brand inside the component.
const FOREGROUND = "#0b1220";
const MUTED_FOREGROUND = "#64748b";
const BORDER = "#e2e8f0";
const CARD_BG = "#ffffff";
const PAGE_BG = "#f8fafc";
const PANEL_BG = "#f1f5f9";

// Destructive palette — mirrors the theme's `--destructive` token in both
// schemes: light `0 84.2% 60.2%` (#ef4444) is the gradient start and accent
// rule, dark `0 62.8% 30.6%` (#7f1d1d) the gradient end, with tints derived
// from the same hue for the panel surface, border, and text.
const DESTRUCTIVE = "#ef4444";
const DESTRUCTIVE_DARK = "#7f1d1d";
const DESTRUCTIVE_STRONG = "#b91c1c";
const DESTRUCTIVE_BG = "#fef2f2";
const DESTRUCTIVE_BORDER = "#fecaca";
const DESTRUCTIVE_FOREGROUND = "#7f1d1d";

// Amber — mirrors theme `--warning: oklch(82% 0.189 84.429)` with its
// `--warning-foreground: oklch(41% 0.112 45.904)`, used for the
// "before the deadline" checklist.
const AMBER_DARK = "#b45309";
const AMBER_BG = "#fffbeb";
const AMBER_BORDER = "#fde68a";
const AMBER_FOREGROUND = "#78350f";

const MONOSPACE_STACK =
  "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function wholeCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined;
}

function pluralDays(days: number): string {
  return `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}`;
}

export default function AccountDeletionScheduledEmail(
  props: AccountDeletionScheduledEmailProps,
): ReactElement {
  if (process.env.NODE_ENV !== "development") {
    if (typeof props.cancelDeletionUrl !== "string") {
      throw new Error(
        "Missing 'cancelDeletionUrl' in props for AccountDeletionScheduledEmail template!",
      );
    }
    if (typeof props.deletionDate !== "string") {
      throw new Error(
        "Missing 'deletionDate' in props for AccountDeletionScheduledEmail template!",
      );
    }
  }

  const brand = getEmailBrand();
  const BRAND_BLUE_DARK = brand.colors.accentDark;

  const productName: string = nonEmpty(props.productName) ?? brand.productName;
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

  // "6 days left to cancel" when we know how long is left, otherwise the date
  // carries the urgency on its own.
  const countdownLabel: string =
    typeof daysRemaining === "number"
      ? daysRemaining === 0
        ? "Deleting today"
        : `${pluralDays(daysRemaining)} left to cancel`
      : "Scheduled for deletion";

  const previewText: string =
    typeof daysRemaining === "number" && daysRemaining > 0
      ? `Your ${productName} account is scheduled for deletion on ${deletionDate}. You have ${pluralDays(daysRemaining)} to cancel.`
      : `Your ${productName} account is scheduled for deletion on ${deletionDate}.`;

  const metaRows: Array<[string, string, boolean]> = [];
  if (accountEmail) {
    metaRows.push(["Account", accountEmail, false]);
  }
  if (organizationName) {
    metaRows.push(["Organization", organizationName, false]);
  }
  if (requestId) {
    metaRows.push(["Request ID", requestId, true]);
  }
  if (requestedAt) {
    metaRows.push(["Requested", requestedAt, false]);
  }
  if (requestedByEmail) {
    metaRows.push(["Requested by", requestedByEmail, false]);
  }
  if (requestedByIpAddress) {
    metaRows.push(["IP address", requestedByIpAddress, true]);
  }
  if (typeof gracePeriodDays === "number") {
    metaRows.push(["Cancellation window", pluralDays(gracePeriodDays), false]);
  }
  metaRows.push(["Deletes on", deletionDate, false]);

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
              background: `linear-gradient(135deg, ${DESTRUCTIVE} 0%, ${DESTRUCTIVE_DARK} 100%)`,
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
              {productName} · Account deletion
            </Text>
            <Heading
              as="h1"
              style={{
                color: "#ffffff",
                fontSize: "26px",
                fontWeight: 700,
                lineHeight: "1.25",
                margin: "8px 0 0 0",
              }}
            >
              Your account is scheduled for deletion.
            </Heading>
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
              We received a request to permanently delete
              {accountEmail ? " the " : " your "}
              {productName} account
              {accountEmail ? ` for ${accountEmail}` : ""}
              {organizationName ? ` in ${organizationName}` : ""}. Nothing has
              been erased yet — if this wasn't you, or you've changed your
              mind, you can still stop it.
            </Text>
          </Section>

          <Section style={{ padding: "16px 32px 0 32px" }}>
            <div
              style={{
                backgroundColor: DESTRUCTIVE_BG,
                border: `1px solid ${DESTRUCTIVE_BORDER}`,
                borderLeft: `4px solid ${DESTRUCTIVE}`,
                borderRadius: "8px",
                padding: "16px 18px",
              }}
            >
              <Text
                style={{
                  color: DESTRUCTIVE_STRONG,
                  fontSize: "11px",
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  margin: 0,
                  textTransform: "uppercase",
                }}
              >
                {countdownLabel}
              </Text>
              <Text
                style={{
                  color: DESTRUCTIVE_FOREGROUND,
                  fontSize: "20px",
                  fontWeight: 700,
                  lineHeight: "1.35",
                  margin: "6px 0 0 0",
                }}
              >
                {deletionDate}
              </Text>
              <Text
                style={{
                  color: DESTRUCTIVE_STRONG,
                  fontSize: "13px",
                  lineHeight: "1.55",
                  margin: "4px 0 0 0",
                }}
              >
                On this date your account and its data are erased permanently.
                This cannot be undone afterwards.
              </Text>
            </div>
          </Section>

          <Section style={{ padding: "20px 32px 8px 32px" }}>
            <Button
              href={props.cancelDeletionUrl}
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
              Keep my account
            </Button>
          </Section>

          <Section style={{ padding: "8px 32px 16px 32px" }}>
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
                href={props.cancelDeletionUrl}
                style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
              >
                {props.cancelDeletionUrl}
              </a>
            </Text>
          </Section>

          <Section style={{ padding: "0 32px 0 32px" }}>
            <div
              style={{
                backgroundColor: AMBER_BG,
                border: `1px solid ${AMBER_BORDER}`,
                borderRadius: "8px",
                padding: "14px 16px",
              }}
            >
              <Text
                style={{
                  color: AMBER_DARK,
                  fontSize: "11px",
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  margin: "0 0 4px 0",
                  textTransform: "uppercase",
                }}
              >
                Before {deletionDate}
              </Text>
              <Text
                style={{
                  color: AMBER_FOREGROUND,
                  fontSize: "13px",
                  lineHeight: "1.55",
                  margin: 0,
                }}
              >
                {dataExportUrl ? (
                  <>
                    Download a copy of your data while you still can —{" "}
                    <a
                      href={dataExportUrl}
                      style={{
                        color: AMBER_DARK,
                        fontWeight: 600,
                        textDecoration: "underline",
                      }}
                    >
                      export your account data
                    </a>
                    . Also hand over anything your team still needs, such as
                    shared documents or API integrations you own.
                  </>
                ) : (
                  <>
                    Download a copy of anything you want to keep, and hand over
                    anything your team still needs, such as shared documents or
                    API integrations you own.
                  </>
                )}
              </Text>
            </div>
          </Section>

          {deletedItems.length > 0 ? (
            <Section style={{ padding: "16px 32px 0 32px" }}>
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
                What gets deleted
              </Text>
              <div
                style={{
                  backgroundColor: PANEL_BG,
                  border: `1px solid ${BORDER}`,
                  borderRadius: "8px",
                  padding: "6px 16px",
                }}
              >
                <table
                  role="presentation"
                  cellPadding={0}
                  cellSpacing={0}
                  style={{ borderCollapse: "collapse", width: "100%" }}
                >
                  <tbody>
                    {deletedItems.map((entry, index) => (
                      <tr key={`${entry.label}-${index}`}>
                        <td
                          style={{
                            borderTop:
                              index === 0 ? "none" : `1px solid ${BORDER}`,
                            color: FOREGROUND,
                            fontSize: "14px",
                            fontWeight: 500,
                            lineHeight: "1.6",
                            padding: "10px 12px 10px 0",
                            verticalAlign: "top",
                          }}
                        >
                          {entry.label}
                        </td>
                        <td
                          style={{
                            borderTop:
                              index === 0 ? "none" : `1px solid ${BORDER}`,
                            color: MUTED_FOREGROUND,
                            fontSize: "13px",
                            lineHeight: "1.6",
                            padding: "10px 0",
                            textAlign: "right",
                            verticalAlign: "top",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {nonEmpty(entry.detail) ?? ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          ) : null}

          <Section style={{ padding: "16px 32px 0 32px" }}>
            <Text
              style={{
                color: MUTED_FOREGROUND,
                fontSize: "12px",
                fontWeight: 600,
                letterSpacing: "0.04em",
                margin: "0 0 4px 0",
                textTransform: "uppercase",
              }}
            >
              Request details
            </Text>
            <table
              role="presentation"
              cellPadding={0}
              cellSpacing={0}
              style={{ borderCollapse: "collapse", width: "100%" }}
            >
              <tbody>
                {metaRows.map(([label, value, mono]) => (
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
                        fontFamily: mono ? MONOSPACE_STACK : undefined,
                        fontSize: "13px",
                        fontWeight: 500,
                        lineHeight: "1.6",
                        padding: "4px 0",
                        verticalAlign: "top",
                        wordBreak: mono ? "break-all" : undefined,
                      }}
                    >
                      {value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          {legalRetentionNote ? (
            <Section style={{ padding: "16px 32px 0 32px" }}>
              <div
                style={{
                  backgroundColor: PANEL_BG,
                  border: `1px solid ${BORDER}`,
                  borderRadius: "8px",
                  padding: "12px 14px",
                }}
              >
                <Text
                  style={{
                    color: MUTED_FOREGROUND,
                    fontSize: "11px",
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    margin: "0 0 4px 0",
                    textTransform: "uppercase",
                  }}
                >
                  What we have to keep
                </Text>
                <Text
                  style={{
                    color: FOREGROUND,
                    fontSize: "13px",
                    lineHeight: "1.6",
                    margin: 0,
                  }}
                >
                  {legalRetentionNote}
                </Text>
              </div>
            </Section>
          ) : null}

          <Section style={{ padding: "20px 32px 0 32px" }}>
            <Text
              style={{
                color: MUTED_FOREGROUND,
                fontSize: "13px",
                lineHeight: "1.6",
                margin: 0,
              }}
            >
              The cancellation link above is tied to this request and should be
              treated like a password — anyone who has it can stop or restore
              the deletion, so please don't forward this email.
            </Text>
          </Section>

          {helpUrl ? (
            <Section style={{ padding: "12px 32px 0 32px" }}>
              <Text
                style={{
                  color: MUTED_FOREGROUND,
                  fontSize: "13px",
                  lineHeight: "1.6",
                  margin: 0,
                }}
              >
                <a
                  href={helpUrl}
                  style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
                >
                  How account deletion works
                </a>
              </Text>
            </Section>
          ) : null}

          <Hr style={{ borderColor: BORDER, margin: "24px 32px 0 32px" }} />

          <Section style={{ padding: "20px 32px 28px 32px" }}>
            <Text
              style={{
                color: MUTED_FOREGROUND,
                fontSize: "13px",
                lineHeight: "1.6",
                margin: 0,
              }}
            >
              Didn't request this? Use the link above to keep your account, then
              contact us right away at{" "}
              <a
                href={`mailto:${supportEmail}`}
                style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
              >
                {supportEmail}
              </a>
              {requestId ? ` and quote request ID ${requestId}` : ""}.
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
            email because deletion was requested for your account
            {accountEmail ? ` (${accountEmail})` : ""}.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

AccountDeletionScheduledEmail.PreviewProps = {
  recipientName: "Jane Doe",
  accountEmail: "jane.doe@example.com",
  organizationName: "Acme Platform",
  cancelDeletionUrl:
    "https://example.com/account/deletion/del_4c9a71f8e2/cancel?token=example-token",
  deletionDate: "Dec 26, 2026 09:00 UTC",
  requestId: "del_4c9a71f8e2",
  requestedAt: "Dec 12, 2026 09:00 UTC",
  requestedByEmail: "jane.doe@example.com",
  requestedByIpAddress: "203.0.113.42",
  gracePeriodDays: 14,
  daysRemaining: 6,
  dataExportUrl: "https://example.com/settings/data-exports",
  deletedItems: [
    { label: "Schemas", detail: "412 records" },
    { label: "Vault documents", detail: "1,208 records" },
    { label: "API keys", detail: "3 keys · revoked" },
    { label: "Team memberships", detail: "2 organizations" },
    { label: "Audit log", detail: "36,540 rows" },
  ],
  legalRetentionNote:
    "Billing records and paid invoices are kept for 7 years to meet tax and accounting obligations. Everything else is erased.",
  helpUrl: "https://example.com/help/account-deletion",
} satisfies AccountDeletionScheduledEmailProps;
