import AccountDeletionScheduledEmail from "@/email-templates/account-deletion-scheduled";
import ApiKeyCreatedEmail from "@/email-templates/api-key-created";
import DataExportReadyEmail from "@/email-templates/data-export-ready";
import FollowUpSurveyEmail from "@/email-templates/follow-up-survey";
import MagicLinkSignInEmail from "@/email-templates/magic-link-sign-in";
import MailingListConfirmationEmail from "@/email-templates/mailing-list-confirmation";
import TestEmail from "@/email-templates/my-test-email";
import OrganizationMfaRequiredEmail from "@/email-templates/organization-mfa-required";
import PasswordResetEmail from "@/email-templates/password-reset";
import PaymentFailedEmail from "@/email-templates/payment-failed";
import PaymentMethodExpiringEmail from "@/email-templates/payment-method-expiring";
import PaymentReceiptEmail from "@/email-templates/payment-receipt";
import ScheduledMaintenanceEmail from "@/email-templates/scheduled-maintenance";
import SecurityAlertEmail from "@/email-templates/security-alert";
import SubscriptionCancelledEmail from "@/email-templates/subscription-cancelled";
import TeamInvitationEmail from "@/email-templates/team-invitation";
import TeamInvitationAcceptedEmail from "@/email-templates/team-invitation-accepted";
import TrialEndingEmail from "@/email-templates/trial-ending";
import UpcomingRenewalEmail from "@/email-templates/upcoming-renewal";
import UsageLimitWarningEmail from "@/email-templates/usage-limit-warning";
import VerifyEmail from "@/email-templates/verify-email";
import WelcomeEmail from "@/email-templates/welcome";
import type { EmailTemplateId } from "./EmailTemplatesCatalog";

/**
 * Sample props for every template in the catalog, sourced directly from
 * each template component's static `.PreviewProps` (the same fixture
 * `bun run dev:mail` uses to render react-email previews). Used by the
 * admin preview route to render previews without requiring the caller
 * to supply props, and by the validateProps unit test to assert each
 * template's runtime validator accepts a known-good payload.
 *
 * The `satisfies` clause forces every catalog entry to have a sample —
 * adding a new template id to the catalog without setting `.PreviewProps`
 * on its component (or omitting the entry here) is a type error.
 */
export const sampleEmailTemplateProps = {
  "account-deletion-scheduled": AccountDeletionScheduledEmail.PreviewProps,
  "api-key-created": ApiKeyCreatedEmail.PreviewProps,
  "data-export-ready": DataExportReadyEmail.PreviewProps,
  "follow-up-survey": FollowUpSurveyEmail.PreviewProps,
  "magic-link-sign-in": MagicLinkSignInEmail.PreviewProps,
  "mailing-list-confirmation": MailingListConfirmationEmail.PreviewProps,
  "my-test-email": TestEmail.PreviewProps,
  "organization-mfa-required": OrganizationMfaRequiredEmail.PreviewProps,
  "password-reset": PasswordResetEmail.PreviewProps,
  "payment-failed": PaymentFailedEmail.PreviewProps,
  "payment-method-expiring": PaymentMethodExpiringEmail.PreviewProps,
  "payment-receipt": PaymentReceiptEmail.PreviewProps,
  "scheduled-maintenance": ScheduledMaintenanceEmail.PreviewProps,
  "security-alert": SecurityAlertEmail.PreviewProps,
  "subscription-cancelled": SubscriptionCancelledEmail.PreviewProps,
  "team-invitation": TeamInvitationEmail.PreviewProps,
  "team-invitation-accepted": TeamInvitationAcceptedEmail.PreviewProps,
  "trial-ending": TrialEndingEmail.PreviewProps,
  "upcoming-renewal": UpcomingRenewalEmail.PreviewProps,
  "usage-limit-warning": UsageLimitWarningEmail.PreviewProps,
  "verify-email": VerifyEmail.PreviewProps,
  welcome: WelcomeEmail.PreviewProps,
} satisfies Record<EmailTemplateId, Record<string, unknown>>;

export default sampleEmailTemplateProps;
