import "server-only";

import { isOperationError } from "@schemavaults/openapi-operations";
import { defineOperation } from "@/lib/api/define-operation";
import { adminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { badRequest, internalError, notFound } from "@/lib/api/errors";
import { dataMessageResponse, errorResponses } from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import {
  DeploymentSettingsRegistry,
  MailingListRegistry,
  UnsubscribeTokensRegistry,
} from "@/lib/mail-db";
import { MAX_RECIPIENTS_PER_SEND } from "@/lib/send-request";
import { generateConfirmationToken } from "@/lib/mailing-list-confirmation-tokens/generateConfirmationToken";
import {
  createConfirmationRequest,
  sendConfirmationRequestEmail,
} from "@/lib/mailing-list-confirmation-tokens/confirmationRequests";
import { getMailServerBaseUrl } from "@/lib/mail-server-base-url";
import {
  deliverToEachRecipient,
  describeMissingSenderIdentification,
  evaluateMailingListSendCompliance,
  planReconfirmation,
  RECONFIRMATION_TTL_MS,
  unsubscribePageUrl,
  type SenderIdentificationSettings,
} from "@/lib/mailing-list-compliance";
import {
  reconfirmMailingListMembersBodySchema,
  reconfirmMailingListMembersResultSchema,
  type ReconfirmMailingListMembersResult,
} from "./reconfirm-request-body-schema";

// Asks a list's active members who have no consent record (most joined
// before double opt-in existed) to confirm their subscription, by emailing
// them the `mailing-list-confirmation` request (requestKind
// 'reconfirmation', with their personal unsubscribe link). Confirming
// records their consent (POST /api/mailing-lists/confirm); nobody is
// removed automatically. Each run emails at most MAX_RECIPIENTS_PER_SEND
// members, one at a time, skipping members with an unexpired request
// outstanding, so running it again emails the next batch and never anyone
// twice.
export const reconfirmMailingListMembers = defineOperation({
  method: "post",
  path: "/api/mailing-lists/reconfirm",
  operationId: "reconfirmMailingListMembers",
  tags: [OPENAPI_TAGS.mailingLists],
  summary: "Ask members without a consent record to confirm",
  description: `Emails a subscription confirmation request to the list's active members who have no consent record, at most ${MAX_RECIPIENTS_PER_SEND} per call, skipping members with an unexpired request outstanding (links stay valid for 30 days). A member who confirms gets a consent record; nobody is removed. Call again for the next batch (\`remaining_count\`). \`dryRun\` only counts. A real run on a public list is refused while the sender identification at /admin/settings is incomplete.`,
  auth: adminAuth(mailServerApiScopes.mailingListsWrite),
  request: {
    body: {
      contentType: "application/json",
      schema: reconfirmMailingListMembersBodySchema,
      lenientContentType: true,
    },
  },
  responses: {
    200: dataMessageResponse(
      "What the run did (or, for a dry run, would do).",
      reconfirmMailingListMembersResultSchema,
    ),
    ...errorResponses({
      400: "A real run on a public list while the sender identification is incomplete (`sender_identification_missing`).",
      404: "No mailing list has the ID.",
      500: "Failed to load the list or to prepare the requests.",
    }),
  },
  handler: async (ctx) => {
    const { mailing_list_id, dryRun } = ctx.body;

    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const registry = new MailingListRegistry(dbh);

      const list = await registry.findMailingList(mailing_list_id);
      if (list === null) {
        throw notFound(
          `No mailing list has the ID '${mailing_list_id}'.`,
          "mailing_list_not_found",
        );
      }

      const settings = await new DeploymentSettingsRegistry(dbh).getSettings();
      const sender: SenderIdentificationSettings = {
        sender_business_name: settings.sender_business_name,
        sender_mailing_address: settings.sender_mailing_address,
        sender_contact: settings.sender_contact,
      };
      const compliance = evaluateMailingListSendCompliance({
        listIsPublic: list.public,
        dryRun,
        settings: sender,
      });
      if (compliance.refused) {
        throw badRequest(
          describeMissingSenderIdentification(compliance.missing),
          "sender_identification_missing",
        );
      }

      const now = Date.now();
      const [membership, outstandingRequests] = await Promise.all([
        registry.getMailingListMembership(mailing_list_id),
        registry.listOutstandingConfirmationRequests(mailing_list_id, now),
      ]);
      const plan = planReconfirmation({
        members: membership.members,
        outstandingRequests,
        now,
        limit: MAX_RECIPIENTS_PER_SEND,
      });

      const result: ReconfirmMailingListMembersResult = {
        mailing_list_id,
        dry_run: dryRun,
        without_consent_count: plan.without_consent_count,
        already_requested_count: plan.already_requested_count,
        to_email_count: plan.to_email.length,
        emailed_count: 0,
        failed_count: 0,
        remaining_count: plan.remaining_count,
        missing_sender_identification: compliance.missing,
      };

      if (dryRun || plan.to_email.length === 0) {
        return ctx.json(200, {
          success: true,
          data: result,
          message: dryRun
            ? `${plan.to_email.length} of the ${plan.without_consent_count} members without a consent record would be asked to confirm.`
            : "No member needs to be asked right now.",
        });
      }

      // Each request carries the member's personal unsubscribe link.
      const issued = await Promise.all(
        plan.to_email.map(async (email) => ({
          email,
          token: await generateConfirmationToken(),
        })),
      );
      await new UnsubscribeTokensRegistry(dbh).createTokens(
        issued.map(({ email, token }) => ({
          token_hash: token.hash,
          mailing_list_id,
          email,
        })),
      );

      const baseUrl = getMailServerBaseUrl();
      const summary = await deliverToEachRecipient(
        plan.to_email,
        async (email, index) => {
          const request = await createConfirmationRequest(registry, {
            mailingList: list,
            email,
            source: "reconfirmation",
            sender,
            ttl_ms: RECONFIRMATION_TTL_MS,
          });
          try {
            await sendConfirmationRequestEmail(request, {
              unsubscribeUrl: unsubscribePageUrl(
                baseUrl,
                issued[index]!.token.plaintext,
              ),
            });
          } catch (e: unknown) {
            // Not sent: end the request so the next run asks again.
            await registry
              .expirePendingSubscription(request.pending_subscription_id, Date.now())
              .catch((expireErr: unknown) =>
                console.error(
                  "Failed to end an unsent re-confirmation request: ",
                  expireErr,
                ),
              );
            throw e;
          }
        },
      );

      for (const failure of summary.failed) {
        console.error(
          `[/api/mailing-lists/reconfirm] Failed to ask a member of mailing list '${mailing_list_id}' (${failure.email}) to confirm: ${failure.error}`,
        );
      }

      result.emailed_count = summary.delivered_count;
      result.failed_count = summary.failed.length;
      result.remaining_count = plan.remaining_count + summary.failed.length;

      console.log(
        `[/api/mailing-lists/reconfirm] [admin=${ctx.auth.user.uid}] Asked ${summary.delivered_count} members of mailing list '${mailing_list_id}' to confirm (${summary.failed.length} failed, ${result.remaining_count} remaining).`,
      );

      return ctx.json(200, {
        success: true,
        data: result,
        message: `Asked ${summary.delivered_count} members to confirm their subscription${summary.failed.length > 0 ? `; ${summary.failed.length} could not be emailed` : ""}. ${result.remaining_count} still to ask.`,
      });
    } catch (e: unknown) {
      if (isOperationError(e)) throw e;
      console.error("Failed to ask mailing list members to re-confirm: ", e);
      throw internalError(
        "Failed to ask the mailing list's members to confirm their subscription!",
      );
    }
  },
});
