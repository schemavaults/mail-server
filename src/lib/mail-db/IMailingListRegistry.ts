import type { MailingListDefinition } from "@/lib/mailing-list-definition";
import type { MailingListSubscriber } from "./mailing-list-subscriber-table";
import type {
  MailingListMembership,
  MailingListSubscriberStatus,
} from "./mailing-list-membership";
import type { PendingSubscription } from "./pending-subscriptions-table";
import type {
  ConsentPurposeSnapshot,
  SubscriberConsentRecord,
} from "@/lib/mailing-list-compliance/consent";

/** One mailing list an address subscribed to, and whether it is still in it. */
export interface SubscriberMembership extends MailingListSubscriberStatus {
  mailing_list_id: MailingListDefinition["mailing_list_id"];
}

export interface CreatePendingSubscriptionInput {
  mailing_list_id: MailingListDefinition["mailing_list_id"];
  email: string;
  token_hash: string;
  ttl_ms: number;
  /** What the emailed request shows (stored for the consent record). */
  snapshot?: ConsentPurposeSnapshot | null;
}

/** An unconfirmed, unexpired confirmation request. */
export interface OutstandingConfirmationRequestRow {
  email: string;
  expires_at: number;
  confirmed_at: null;
}

export interface CreatePendingSubscriptionResult {
  pending_subscription_id: string;
  expires_at: number;
}

export interface IMailingListRegistry {
  listMailingLists: (
    query_type: "public" | "all",
  ) => Promise<readonly MailingListDefinition[]>;
  createMailingList: (newMailingList: MailingListDefinition) => Promise<void>;
  joinMailingList: (
    mailingListId: MailingListDefinition["mailing_list_id"],
    email: string,
  ) => Promise<void>;
  leaveMailingList: (
    mailingListId: MailingListDefinition["mailing_list_id"],
    email: string,
  ) => Promise<void>;
  /** Every SUBSCRIBERS row, unsubscribed addresses included. */
  listSubscribers: (
    mailingListId: MailingListDefinition["mailing_list_id"],
  ) => Promise<readonly MailingListSubscriber[]>;
  /** Who is in the list: the addresses a send to it reaches, and who left. */
  getMailingListMembership: (
    mailingListId: MailingListDefinition["mailing_list_id"],
  ) => Promise<MailingListMembership>;
  /** Membership of every list with at least one subscriber, keyed by list ID. */
  listMailingListMemberships: () => Promise<
    ReadonlyMap<MailingListDefinition["mailing_list_id"], MailingListMembership>
  >;
  /** The lists an address subscribed to (case-insensitive), oldest first. */
  listSubscriberMemberships: (
    email: string,
  ) => Promise<readonly SubscriberMembership[]>;
  getMailingList: (
    mailingListId: MailingListDefinition["mailing_list_id"],
  ) => Promise<MailingListDefinition>;
  isAlreadySubscribed: (
    mailingListId: MailingListDefinition["mailing_list_id"],
    email: string,
  ) => Promise<boolean>;
  createPendingSubscription: (
    input: CreatePendingSubscriptionInput,
  ) => Promise<CreatePendingSubscriptionResult>;
  findPendingSubscriptionByTokenHash: (
    token_hash: string,
  ) => Promise<PendingSubscription | null>;
  markPendingSubscriptionConfirmed: (
    pending_subscription_id: string,
    now: number,
  ) => Promise<void>;
  expirePendingSubscription: (
    pending_subscription_id: string,
    now: number,
  ) => Promise<void>;
  recordSubscriberConsent: (
    mailingListId: MailingListDefinition["mailing_list_id"],
    email: string,
    record: SubscriberConsentRecord,
  ) => Promise<boolean>;
  listOutstandingConfirmationRequests: (
    mailingListId: MailingListDefinition["mailing_list_id"],
    now: number,
  ) => Promise<readonly OutstandingConfirmationRequestRow[]>;
  findMailingList: (
    mailingListId: MailingListDefinition["mailing_list_id"],
  ) => Promise<MailingListDefinition | null>;
}
