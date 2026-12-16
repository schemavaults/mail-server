import "server-only";

import { isOperationError } from "@schemavaults/openapi-operations";
import { z } from "@/lib/zod-openapi";
import { badRequest, internalError } from "@/lib/api/errors";
import DefaultMailSenderAddress from "@/lib/DefaultMailSenderAddress";
import {
  isMailTransportKind,
  loadMailTransportsAvailability,
  MAIL_TRANSPORT_KINDS,
  TEST_DATABASE_MAIL_TRANSPORT,
  type IMailTransportsAvailability,
  type MailTransportKind,
} from "@/lib/mail-transport";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import {
  DeploymentSettingsRegistry,
  MailingListRegistry,
  MailKeysRegistry,
  MailTransportSettingsRegistry,
} from "@/lib/mail-db";
import {
  describeMissingSenderIdentification,
  evaluateMailingListSendCompliance,
  type SenderIdentificationSettings,
  type SenderIdentificationSettingName,
} from "@/lib/mailing-list-compliance/sender-identification";
import type { SendEmailRequestBody } from "@/app/api/send/send-email-request-body-schema";
import { enforceApiKeyScopes } from "./enforce-api-key-scopes";

const uuidSchema = z.string().uuid();

// Cap on `to` recipients per send call, applied to every transport. Matches
// the limit the Resend API enforces per call; SMTP sends keep the same cap so
// mailing-list behavior is identical regardless of the configured transport.
export const MAX_RECIPIENTS_PER_SEND = 50;

/** The mailing list a send goes to, and who it says the email is from. */
export interface PreparedMailingListSend {
  mailing_list_id: string;
  name: string;
  public: boolean;
  /** The deployment's sender identification, for every member's footer. */
  senderIdentification: SenderIdentificationSettings;
  /**
   * Sender identification settings that are not set. Non-empty only for
   * dry runs and private lists: a real send to a public list is refused.
   */
  missingSenderIdentification: SenderIdentificationSettingName[];
}

/** A send request that passed every check, ready for `dispatchPreparedSend()`. */
export interface PreparedSend {
  body: SendEmailRequestBody;
  /** The API key the request came with; null for administrators. */
  apiKeyId: string | null;
  dryRun: boolean;
  transportId: MailTransportKind;
  /** The sender: the request's `from`, or the deployment's default sender. */
  from: string;
  /** Who the email goes to: the request's `to`, or a mailing list's members. */
  to: string | string[];
  /** The mailing list the request's `to` named, if it named one. */
  mailingListId: string | null;
  /**
   * Set when `to` named a mailing list: the send then goes out as one email
   * per member (`to` lists them), each with the list footer and its own
   * unsubscribe link.
   */
  mailingList: PreparedMailingListSend | null;
}

/**
 * Checks a send request and resolves what it sends through and to whom,
 * throwing the `/api/send` operation errors (400 / 403 / 500) for refusals:
 * the transport (an explicit one must be known and configured), the
 * test-database transport's admin kill switch, an API key's scopes (see
 * `enforceApiKeyScopes()`; administrators, `apiKeyId` null, bypass them) and
 * a mailing list's members when `to` is its UUID. A mailing-list send
 * takes no cc/bcc (each member gets their own email, so a cc would get one
 * copy per member), and a real send to a PUBLIC list is refused while the
 * sender identification settings are incomplete (CASL; see
 * `evaluateMailingListSendCompliance()`).
 */
export async function prepareSend(
  body: SendEmailRequestBody,
  options: { apiKeyId: string | null },
): Promise<PreparedSend> {
  const { apiKeyId } = options;
  const dryRun: boolean = body.dryRun === true;

  let to: string | string[] = body.to;
  const from: string =
    typeof body.from === "string" ? body.from : DefaultMailSenderAddress;

  const toIsUuid: boolean =
    typeof to === "string" && uuidSchema.safeParse(to).success;

  // Each member of a list gets an email of their own, addressed to them
  // only, so no member sees another's address. A cc/bcc would receive one
  // copy per member, so mailing-list sends refuse them.
  if (toIsUuid && (hasAddresses(body.cc) || hasAddresses(body.bcc))) {
    throw badRequest(
      "A send to a mailing list goes out as one email per member and cannot have cc or bcc recipients. Send to the cc/bcc addresses separately.",
      "cc_bcc_not_allowed_for_mailing_list",
    );
  }

  // ---- Transport resolution ----
  // An explicitly requested transport must be a known id AND configured on
  // this deployment (400 otherwise, dryRun included). An omitted transport
  // resolves to the deployment default without a configured-check, so
  // dryRun requests keep working on deployments with no transport
  // configured; a real send through an unconfigured default still surfaces
  // the config error at dispatch, as it always has.
  let transportAvailability: IMailTransportsAvailability;
  try {
    transportAvailability = loadMailTransportsAvailability();
  } catch (e: unknown) {
    console.error("Failed to resolve mail transport availability: ", e);
    throw internalError("Mail transport configuration is invalid!");
  }
  const requestedTransport: string | undefined = body.transport;
  if (requestedTransport !== undefined) {
    if (!isMailTransportKind(requestedTransport)) {
      throw badRequest(
        `Unknown transport '${requestedTransport}'! Expected one of: ${MAIL_TRANSPORT_KINDS.join(", ")}.`,
        "unknown_transport",
      );
    }
    if (!transportAvailability.configured.includes(requestedTransport)) {
      throw badRequest(
        `Transport '${requestedTransport}' is not configured on this server.`,
        "transport_not_configured",
      );
    }
  }
  const transportId: MailTransportKind =
    requestedTransport !== undefined && isMailTransportKind(requestedTransport)
      ? requestedTransport
      : transportAvailability.defaultTransport;

  // The test-database transport carries a runtime admin kill switch on top
  // of its env opt-in (toggled at /admin/transports), so real users can be
  // locked out of fake sending without a redeploy. Enforce it here for a
  // clean 400; the transport itself re-checks at dispatch as defense in
  // depth. Mirroring the configured-check above, a dryRun that merely
  // *defaults* to this transport is exempt so dryRun validation keeps
  // working regardless of transport state.
  if (
    transportId === TEST_DATABASE_MAIL_TRANSPORT &&
    (requestedTransport !== undefined || !dryRun)
  ) {
    let enabled: boolean;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const settings = new MailTransportSettingsRegistry(dbh);
      enabled = await settings.isTransportEnabled(TEST_DATABASE_MAIL_TRANSPORT);
    } catch (e: unknown) {
      console.error(
        `Failed to check whether the '${TEST_DATABASE_MAIL_TRANSPORT}' transport is enabled: `,
        e,
      );
      throw internalError("Failed to check mail transport settings!");
    }
    if (!enabled) {
      throw badRequest(
        `Transport '${TEST_DATABASE_MAIL_TRANSPORT}' has been disabled by an administrator.`,
        "transport_disabled",
      );
    }
  }

  // Open a single ServerlessDatabase handle for the lifetime of any DB
  // work this request needs (scope lookup + mailing-list expansion).
  // If neither path runs we skip opening the handle entirely.
  let mailingListId: string | null = null;
  let mailingList: PreparedMailingListSend | null = null;
  const needsDb: boolean = apiKeyId !== null || toIsUuid;
  if (needsDb) {
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();

      // ---- Scope enforcement (API-key callers only) ----
      if (apiKeyId !== null) {
        const keysRegistry = new MailKeysRegistry(dbh);
        const scopes = await keysRegistry.getApiKeyScopes(apiKeyId);
        enforceApiKeyScopes(scopes, {
          body,
          transportId,
          from,
          toIsMailingListId: toIsUuid,
        });
      }

      // ---- Mailing list expansion (any caller, when `to` is a UUID) ----
      if (toIsUuid) {
        const listId: string = to as string;
        const mailRegistry = new MailingListRegistry(dbh);

        // The list's active members: subscribers minus unsubscribed
        // addresses (case-insensitive, each address once).
        const { members } = await mailRegistry.getMailingListMembership(listId);
        const recipients: string[] = members.map((member) => member.email);

        if (recipients.length === 0) {
          throw badRequest(
            "Mailing list has no active subscribers.",
            "empty_mailing_list",
          );
        }
        if (recipients.length > MAX_RECIPIENTS_PER_SEND) {
          throw badRequest(
            `Mailing list has more than ${MAX_RECIPIENTS_PER_SEND} active subscribers; per-send recipient limit exceeded.`,
            "too_many_recipients",
          );
        }

        const list = await mailRegistry.findMailingList(listId);
        if (list === null) {
          throw badRequest(
            "Mailing list has no active subscribers.",
            "empty_mailing_list",
          );
        }

        // ---- Sender identification (CASL) ----
        const settings = await new DeploymentSettingsRegistry(
          dbh,
        ).getSettings();
        const senderIdentification: SenderIdentificationSettings = {
          sender_business_name: settings.sender_business_name,
          sender_mailing_address: settings.sender_mailing_address,
          sender_contact: settings.sender_contact,
        };
        const compliance = evaluateMailingListSendCompliance({
          listIsPublic: list.public,
          dryRun,
          settings: senderIdentification,
        });
        if (compliance.refused) {
          throw badRequest(
            describeMissingSenderIdentification(compliance.missing),
            "sender_identification_missing",
          );
        }

        to = recipients;
        mailingListId = listId;
        mailingList = {
          mailing_list_id: listId,
          name: list.name,
          public: list.public,
          senderIdentification,
          missingSenderIdentification: compliance.missing,
        };
      }
    } catch (e: unknown) {
      if (isOperationError(e)) throw e;
      console.error(
        `Failed to prepare send (apiKeyId='${apiKeyId ?? "none"}', to='${
          typeof body.to === "string" ? body.to : "<array>"
        }'): `,
        e,
      );
      throw internalError("Failed to prepare email for sending!");
    }
  }

  return {
    body,
    apiKeyId,
    dryRun,
    transportId,
    from,
    to,
    mailingListId,
    mailingList,
  };
}

function hasAddresses(value: string | string[] | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  return Array.isArray(value) ? value.length > 0 : value.length > 0;
}
