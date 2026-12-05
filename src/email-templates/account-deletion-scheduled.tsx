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

export interface AccountDeletionScopeEntry {
  /** Name of something the deletion removes, e.g. "Vault documents". */
  label: string;
  /** Optional detail for the entry, e.g. "1,208 documents". */
  detail?: string;
}

export interface AccountDeletionScheduledEmailProps {
  /** URL that cancels the pending deletion and restores the account. */
  cancelDeletionUrl: string;
  /** Human-readable date/time the account is permanently deleted at. */
  deletionDate: string;
  recipientName?: string;
  /** The account's email address, so the recipient knows which account this is. */
  accountEmail?: string;
  /** Organization / workspace being closed along with the account. */
  organizationName?: string;
  /** Whole days left before the deletion runs. Drives the countdown panel. */
  daysRemaining?: number;
  /** Total length of the grace period in days, e.g. 30. */
  gracePeriodDays?: number;
  /** Human-readable timestamp the deletion was requested at. */
  requestedAt?: string;
  /** Who asked for the deletion, e.g. "jane@example.com" or "Workspace owner". */
  requestedBy?: string;
  /** IP address the deletion request came from. */
  requestIpAddress?: string;
  /** Approximate location the deletion request came from. */
  requestLocation?: string;
  /** Opaque identifier of the deletion request, shown for support requests. */
  requestId?: string;
  /** Link to download an account data export before the deletion runs. */
  dataExportUrl?: string;
  /** Data the deletion does NOT remove, e.g. invoices kept for tax law. */
  retainedDataNote?: string;
  /** What the deletion removes, listed in a panel. */
  deletionScope?: AccountDeletionScopeEntry[];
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

// Destructive palette — the literal hex of the @schemavaults/theme
// `--destructive` token in both schemes: light `0 84.2% 60.2%` (#ef4444) and
// dark `0 62.8% 30.6%` (#7f1d1d). Used as the hero gradient and the
// countdown panel so the irreversible action reads as destructive, while the
// reversible "keep my account" action keeps the brand accent.
const DESTRUCTIVE = "#ef4444";
const DESTRUCTIVE_DARK = "#7f1d1d";
const DESTRUCTIVE_STRONG = "#b91c1c";
const DESTRUCTIVE_BG = "#fef2f2";
const DESTRUCTIVE_BORDER = "#fecaca";
const DESTRUCTIVE_FOREGROUND = "#7f1d1d";
// Track behind the grace-period bar: a tinted, de-emphasized destructive.
const DESTRUCTIVE_TRACK = "#fde2e2";

// Amber — mirrors theme `--warning: oklch(82% 0.189 84.429)`, used for the
// "export your data first" nudge.
const AMBER_DARK = "#b45309";
const AMBER_BG = "#fffbeb";
const AMBER_BORDER = "#fde68a";
const AMBER_FOREGROUND = "#78350f";

const MONOSPACE_STACK =
  "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function wholeNonNegative(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0
    ? value
    : undefined;
}

/** "3 days" / "1 day" / "today". */
export function formatDaysRemaining(daysRemaining: number): string {
  if (daysRemaining <= 0) {
    return "today";
  }
  return `${daysRemaining.toLocaleString("en-US")} ${daysRemaining === 1 ? "day" : "days"}`;
}

/**
 * Percentage of the grace period already elapsed, clamped to 0–100. Returns
 * undefined when the inputs can't describe a meaningful bar.
 */
export function gracePeriodElapsedPercent(
  daysRemaining: number | undefined,
  gracePeriodDays: number | undefined,
): number | undefined {
  if (
    typeof daysRemaining !== "number" ||
    typeof gracePeriodDays !== "number" ||
    gracePeriodDays <= 0
  ) {
    return undefined;
  }
  const remaining: number = Math.min(
    Math.max(daysRemaining, 0),
    gracePeriodDays,
  );
  return Math.round(((gracePeriodDays - remaining) / gracePeriodDays) * 100);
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
  const BRAND_BLUE = brand.colors.accent;
  const BRAND_BLUE_DARK = brand.colors.accentDark;

  const productName: string = nonEmpty(props.productName) ?? brand.productName;
  const supportEmail: string =
    nonEmpty(props.supportEmail) ?? brand.supportEmail;
  const greetingName: string = nonEmpty(props.recipientName) ?? "there";

  const deletionDate: string =
    nonEmpty(props.deletionDate) ?? "the end of the grace period";
  const accountEmail: string | undefined = nonEmpty(props.accountEmail);
  const organizationName: string | undefined = nonEmpty(props.organizationName);
  const requestedAt: string | undefined = nonEmpty(props.requestedAt);
  const requestedBy: string | undefined = nonEmpty(props.requestedBy);
  const requestIpAddress: string | undefined = nonEmpty(props.requestIpAddress);
  const requestLocation: string | undefined = nonEmpty(props.requestLocation);
  const requestId: string | undefined = nonEmpty(props.requestId);
  const dataExportUrl: string | undefined = nonEmpty(props.dataExportUrl);
  const retainedDataNote: string | undefined = nonEmpty(props.retainedDataNote);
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

  const elapsedPercent: number | undefined = gracePeriodElapsedPercent(
    daysRemaining,
    gracePeriodDays,
  );

  const previewText: string =
    typeof daysRemaining === "number"
      ? `Your ${productName} account is scheduled for deletion on ${deletionDate} — ${formatDaysRemaining(daysRemaining)} left to cancel.`
      : `Your ${productName} account is scheduled for deletion on ${deletionDate}. You can still cancel.`;

  const metaRows: Array<[string, string, boolean]> = [];
  if (accountEmail) {
    metaRows.push(["Account", accountEmail, false]);
  }
  if (organizationName) {
    metaRows.push(["Organization", organizationName, false]);
  }
  if (requestedAt) {
    metaRows.push(["Requested", requestedAt, false]);
  }
  if (requestedBy) {
    metaRows.push(["Requested by", requestedBy, false]);
  }
  if (requestIpAddress) {
    metaRows.push(["IP address", requestIpAddress, true]);
  }
  if (requestLocation) {
    metaRows.push(["Approx. location", requestLocation, false]);
  }
  if (typeof gracePeriodDays === "number") {
    metaRows.push([
      "Grace period",
      `${gracePeriodDays.toLocaleString("en-US")} ${gracePeriodDays === 1 ? "day" : "days"}`,
      false,
    ]);
  }
  metaRows.push(["Deletes on", deletionDate, false]);
  if (requestId) {
    metaRows.push(["Request ID", requestId, true]);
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
              background: `linear-gradient(135deg, ${DESTRUCTIVE} 0%, ${DESTRUCTIVE_DARK} 100%)`,
              backgroundColor: DESTRUCTIVE_STRONG,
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
              {accountEmail ? " " : " "}
              {accountEmail ? (
                <strong style={{ fontWeight: 600 }}>{accountEmail}</strong>
              ) : (
                "your account"
              )}
              {organizationName ? ` and the ${organizationName} workspace` : ""}
              . Nothing has been deleted yet — the account is deactivated and
              held until{" "}
              <strong style={{ fontWeight: 600 }}>{deletionDate}</strong>, and
              you can cancel at any point before then.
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
                {typeof daysRemaining === "number"
                  ? "Time left to cancel"
                  : "Deletes on"}
              </Text>
              <Text
                style={{
                  color: DESTRUCTIVE_FOREGROUND,
                  fontSize: "24px",
                  fontWeight: 700,
                  lineHeight: "1.25",
                  margin: "6px 0 0 0",
                }}
              >
                {typeof daysRemaining === "number"
                  ? formatDaysRemaining(daysRemaining)
                  : deletionDate}
              </Text>
              {typeof daysRemaining === "number" ? (
                <Text
                  style={{
                    color: DESTRUCTIVE_STRONG,
                    fontSize: "13px",
                    lineHeight: "1.5",
                    margin: "2px 0 0 0",
                  }}
                >
                  Deletion runs {deletionDate}
                  {typeof gracePeriodDays === "number"
                    ? ` · ${gracePeriodDays.toLocaleString("en-US")}-day grace period`
                    : ""}
                </Text>
              ) : null}

              {typeof elapsedPercent === "number" ? (
                <table
                  role="presentation"
                  cellPadding={0}
                  cellSpacing={0}
                  style={{
                    borderCollapse: "collapse",
                    borderRadius: "999px",
                    marginTop: "14px",
                    overflow: "hidden",
                    tableLayout: "fixed",
                    width: "100%",
                  }}
                >
                  <tbody>
                    <tr>
                      {elapsedPercent > 0 ? (
                        <td
                          style={{
                            backgroundColor: DESTRUCTIVE,
                            fontSize: "1px",
                            height: "8px",
                            lineHeight: "8px",
                            width: `${elapsedPercent}%`,
                          }}
                        >
                          &nbsp;
                        </td>
                      ) : null}
                      {elapsedPercent < 100 ? (
                        <td
                          style={{
                            backgroundColor: DESTRUCTIVE_TRACK,
                            fontSize: "1px",
                            height: "8px",
                            lineHeight: "8px",
                            width: `${100 - elapsedPercent}%`,
                          }}
                        >
                          &nbsp;
                        </td>
                      ) : null}
                    </tr>
                  </tbody>
                </table>
              ) : null}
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

          {dataExportUrl ? (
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
                  Download your data first
                </Text>
                <Text
                  style={{
                    color: AMBER_FOREGROUND,
                    fontSize: "13px",
                    lineHeight: "1.55",
                    margin: 0,
                  }}
                >
                  If you do want the account closed, export your data before{" "}
                  {deletionDate} — after the deletion runs we can't recover it.{" "}
                  <a
                    href={dataExportUrl}
                    style={{
                      color: AMBER_DARK,
                      fontWeight: 600,
                      textDecoration: "underline",
                    }}
                  >
                    Request a data export
                  </a>
                  .
                </Text>
              </div>
            </Section>
          ) : null}

          {deletionScope.length > 0 ? (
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
                    {deletionScope.map((entry, index) => (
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

          {retainedDataNote ? (
            <Section style={{ padding: "12px 32px 0 32px" }}>
              <Text
                style={{
                  color: MUTED_FOREGROUND,
                  fontSize: "13px",
                  lineHeight: "1.6",
                  margin: 0,
                }}
              >
                {retainedDataNote}
              </Text>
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
              Deletion request details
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

          <Hr style={{ borderColor: BORDER, margin: "24px 32px 0 32px" }} />

          <Section style={{ padding: "20px 32px 28px 32px" }}>
            <Text
              style={{
                color: FOREGROUND,
                fontSize: "14px",
                fontWeight: 600,
                lineHeight: "1.6",
                margin: "0 0 4px 0",
              }}
            >
              Didn't ask for this?
            </Text>
            <Text
              style={{
                color: MUTED_FOREGROUND,
                fontSize: "13px",
                lineHeight: "1.6",
                margin: 0,
              }}
            >
              Someone with access to your account requested the deletion.{" "}
              <a
                href={props.cancelDeletionUrl}
                style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
              >
                Cancel it now
              </a>
              , change your password, and contact us at{" "}
              <a
                href={`mailto:${supportEmail}`}
                style={{ color: BRAND_BLUE_DARK, textDecoration: "none" }}
              >
                {supportEmail}
              </a>
              {requestId ? ` quoting request ID ${requestId}` : ""}.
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
            email because a deletion was requested for your{" "}
            <a
              href={brand.url}
              style={{ color: BRAND_BLUE, textDecoration: "none" }}
            >
              {productName}
            </a>{" "}
            account.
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
    "https://example.com/account/deletion/del_6b19f4c2e0/cancel?token=example-token",
  deletionDate: "Jan 4, 2027 09:12 UTC",
  daysRemaining: 23,
  gracePeriodDays: 30,
  requestedAt: "Dec 5, 2026 09:12 UTC",
  requestedBy: "jane.doe@example.com",
  requestIpAddress: "203.0.113.42",
  requestLocation: "Austin, TX, US",
  requestId: "del_6b19f4c2e0",
  dataExportUrl: "https://example.com/settings/data-exports",
  retainedDataNote:
    "Invoices and billing records are kept for seven years where tax law requires it, with everything else removed.",
  deletionScope: [
    { label: "Schemas", detail: "412 schemas" },
    { label: "Vault documents", detail: "1,208 documents" },
    { label: "API keys", detail: "6 keys revoked" },
    { label: "Team members", detail: "9 members removed" },
    { label: "Audit log", detail: "36,540 rows" },
  ],
} satisfies AccountDeletionScheduledEmailProps;
