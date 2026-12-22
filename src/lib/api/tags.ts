import type { BuildOpenApiDocumentOptions } from "@schemavaults/openapi-operations";

/**
 * OpenAPI tags shared by the operation definitions, so related operations
 * group together in the rendered docs (one card per tag on /docs).
 */
export const OPENAPI_TAGS = {
  send: "Send",
  mailingLists: "Mailing Lists",
  templates: "Templates",
  branding: "Branding",
  testEmails: "Test Emails",
  adminApiKeys: "Admin: API Keys",
  adminBranding: "Admin: Branding",
  adminCors: "Admin: CORS",
  adminEmailSendLog: "Admin: Email Send Log",
  adminPushNotifications: "Admin: Push Notifications",
  adminSettings: "Admin: Settings",
  adminTemplates: "Admin: Templates",
  adminTransports: "Admin: Transports",
  scheduledJobs: "Scheduled Jobs",
} as const;

/** Tag descriptions for the document's top-level `tags` list. */
export const OPENAPI_TAG_DEFINITIONS: NonNullable<
  BuildOpenApiDocumentOptions["tags"]
> = [
  {
    name: OPENAPI_TAGS.send,
    description:
      "Send transactional or mailing-list email through a configured transport.",
  },
  {
    name: OPENAPI_TAGS.mailingLists,
    description: "Mailing lists, double-opt-in subscriptions, and unsubscribes.",
  },
  {
    name: OPENAPI_TAGS.templates,
    description: "The react-email template catalog.",
  },
  {
    name: OPENAPI_TAGS.branding,
    description: "Public white-label branding assets (logo, favicon).",
  },
  {
    name: OPENAPI_TAGS.testEmails,
    description:
      "Read emails captured by the fake-send test-database transport, for E2E-testing the /api/send flow.",
  },
  {
    name: OPENAPI_TAGS.adminApiKeys,
    description:
      "Manage API keys and their audience, sender, and transport scopes (admin only).",
  },
  {
    name: OPENAPI_TAGS.adminBranding,
    description: "Upload or remove white-label branding assets (admin only).",
  },
  {
    name: OPENAPI_TAGS.adminCors,
    description:
      "Manage the CORS origin allowlist for public API routes (admin only).",
  },
  {
    name: OPENAPI_TAGS.adminEmailSendLog,
    description:
      "Review outbound send attempts: when each email was delivered, or why it failed, and how many went through each transport over time (admin only).",
  },
  {
    name: OPENAPI_TAGS.adminPushNotifications,
    description:
      "Push notifications to admins' devices (the installed app or a browser): the deployment's VAPID keys, your devices, a test notification, and your notification preferences, such as mailing-list sign-up summaries (admin only).",
  },
  {
    name: OPENAPI_TAGS.adminSettings,
    description:
      "Deployment-wide settings, such as the time zone admin pages show times in (admin only).",
  },
  {
    name: OPENAPI_TAGS.adminTemplates,
    description: "Inspect and preview email templates (admin only).",
  },
  {
    name: OPENAPI_TAGS.adminTransports,
    description: "Inspect configured mail transports (admin only).",
  },
  {
    name: OPENAPI_TAGS.scheduledJobs,
    description:
      "Periodic work for a scheduler (Vercel Cron or any cron) presenting the deployment's CRON_SECRET; admins may run it too.",
  },
];
