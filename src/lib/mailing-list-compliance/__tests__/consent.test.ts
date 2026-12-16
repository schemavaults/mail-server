import { describe, expect, test } from "bun:test";
import {
  buildConsentPurposeSnapshot,
  buildSubscriberConsentRecord,
  CONSENT_METHOD_DOUBLE_OPT_IN_EMAIL,
} from "../consent";
import { EMPTY_SENDER_IDENTIFICATION } from "../sender-identification";

describe("buildConsentPurposeSnapshot", () => {
  test("keeps what the request showed: list, purpose and sender", () => {
    expect(
      buildConsentPurposeSnapshot({
        source: "join",
        mailingList: { name: "Newsletter", description: "  Monthly product news. " },
        sender: {
          sender_business_name: "Example Widgets",
          sender_mailing_address: "1 Example Road",
          sender_contact: "hello@example.com",
        },
      }),
    ).toEqual({
      consent_request_source: "join",
      consent_list_name: "Newsletter",
      consent_list_description: "Monthly product news.",
      consent_sender_identification: "Example Widgets\n1 Example Road\nhello@example.com",
    });
  });

  test("stores null for an empty description and no sender identification", () => {
    const snapshot = buildConsentPurposeSnapshot({
      source: "reconfirmation",
      mailingList: { name: "Waitlist", description: " " },
      sender: EMPTY_SENDER_IDENTIFICATION,
    });
    expect(snapshot.consent_list_description).toBeNull();
    expect(snapshot.consent_sender_identification).toBeNull();
  });
});

describe("buildSubscriberConsentRecord", () => {
  test("records the times, the manner and the snapshot", () => {
    expect(
      buildSubscriberConsentRecord({
        requested_at: 1000,
        confirmed_at: 2000,
        snapshot: {
          consent_request_source: "reconfirmation",
          consent_list_name: "Waitlist",
          consent_list_description: null,
          consent_sender_identification: "Example Widgets",
        },
      }),
    ).toEqual({
      consent_requested_at: 1000,
      consent_confirmed_at: 2000,
      consent_method: CONSENT_METHOD_DOUBLE_OPT_IN_EMAIL,
      consent_request_source: "reconfirmation",
      consent_list_name: "Waitlist",
      consent_list_description: null,
      consent_sender_identification: "Example Widgets",
    });
  });

  test("still records times and manner for a request made before snapshots", () => {
    expect(
      buildSubscriberConsentRecord({ requested_at: 1, confirmed_at: 2, snapshot: null }),
    ).toEqual({
      consent_requested_at: 1,
      consent_confirmed_at: 2,
      consent_method: "double_opt_in_email",
      consent_request_source: null,
      consent_list_name: null,
      consent_list_description: null,
      consent_sender_identification: null,
    });
  });
});
