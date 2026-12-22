import "server-only";

import { z } from "@/lib/zod-openapi";
import { defineOperation } from "@/lib/api/define-operation";
import { schedulerOrAdminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { internalError } from "@/lib/api/errors";
import { dataMessageResponse, errorResponses } from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { runMailingListJoinDigests } from "@/lib/push-notifications/server";
import type { MailingListJoinDigestRun } from "@/lib/push-notifications/mailing-list-join-digest";

const digestRunSchema = z
  .object({
    configured: z.boolean().openapi({
      description:
        "False when push notifications are not configured; nothing was done.",
    }),
    candidates: z.number().int().nonnegative().openapi({
      description: "Admins with sign-up summaries on and at least one device.",
    }),
    due: z.number().int().nonnegative().openapi({
      description: "Admins whose period had passed and who had new sign-ups.",
    }),
    notified: z.number().int().nonnegative().openapi({
      description: "Admins a summary was sent to.",
    }),
    devices_delivered: z.number().int().nonnegative(),
    devices_failed: z.number().int().nonnegative(),
    devices_removed: z.number().int().nonnegative(),
  })
  .openapi("PushNotificationSummariesRun");

const DESCRIPTION =
  "Sends every push notification summary that is due: each admin with mailing-list sign-up summaries on gets one if their chosen period (hour, day, week) has passed since their last one and someone joined their chosen lists since. Safe to call as often as wanted (it never notifies anyone more often than they chose); call it hourly, or at least daily. Sign-ups also trigger it, so the first sign-up after a quiet period is reported at once; this call sends what accumulated after. GET is what Vercel Cron sends.";

const NOTES =
  "Schedulers present the deployment's `CRON_SECRET` as a bearer token.";

async function run(): Promise<MailingListJoinDigestRun> {
  try {
    return await runMailingListJoinDigests();
  } catch (e: unknown) {
    console.error("Failed to send push notification summaries: ", e);
    throw internalError("Failed to send push notification summaries!");
  }
}

function describe(result: MailingListJoinDigestRun): string {
  if (!result.configured) {
    return "Push notifications are not configured; nothing to send.";
  }
  return result.notified === 0
    ? "No summaries were due."
    : `Sent ${result.notified} ${result.notified === 1 ? "summary" : "summaries"}.`;
}

export const runPushNotificationSummaries = defineOperation({
  method: "get",
  path: "/api/cron/push-notification-summaries",
  operationId: "runPushNotificationSummaries",
  tags: [OPENAPI_TAGS.scheduledJobs],
  summary: "Send due push notification summaries (scheduler)",
  description: DESCRIPTION,
  auth: schedulerOrAdminAuth(mailServerApiScopes.notificationsWrite, NOTES),
  responses: {
    200: dataMessageResponse("What was sent.", digestRunSchema),
    ...errorResponses({ 500: "Failed to send the summaries." }),
  },
  handler: async (ctx) => {
    const result = await run();
    return ctx.json(200, { success: true, data: result, message: describe(result) });
  },
});

export const runPushNotificationSummariesPost = defineOperation({
  method: "post",
  path: "/api/cron/push-notification-summaries",
  operationId: "runPushNotificationSummariesPost",
  tags: [OPENAPI_TAGS.scheduledJobs],
  summary: "Send due push notification summaries (scheduler, POST)",
  description: DESCRIPTION.replace(
    " GET is what Vercel Cron sends.",
    " The same as the GET, for schedulers that POST.",
  ),
  auth: schedulerOrAdminAuth(mailServerApiScopes.notificationsWrite, NOTES),
  responses: {
    200: dataMessageResponse("What was sent.", digestRunSchema),
    ...errorResponses({ 500: "Failed to send the summaries." }),
  },
  handler: async (ctx) => {
    const result = await run();
    return ctx.json(200, { success: true, data: result, message: describe(result) });
  },
});
