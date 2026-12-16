import { describe, expect, test } from "bun:test";
import {
  describeMissingSenderIdentification,
  EMPTY_SENDER_IDENTIFICATION,
  evaluateMailingListSendCompliance,
  formatSenderIdentification,
  missingSenderIdentificationSettings,
  settingValue,
  type SenderIdentificationSettings,
} from "../sender-identification";

const COMPLETE: SenderIdentificationSettings = {
  sender_business_name: "Example Widgets",
  sender_mailing_address: "1 Example Road\nExample City, NS  A0A 0A0",
  sender_contact: "hello@example.com",
};

describe("settingValue", () => {
  test("trims, and treats blank or missing values as unset", () => {
    expect(settingValue("  Example Widgets \n")).toBe("Example Widgets");
    expect(settingValue("   ")).toBeNull();
    expect(settingValue("")).toBeNull();
    expect(settingValue(null)).toBeNull();
    expect(settingValue(undefined)).toBeNull();
  });
});

describe("missingSenderIdentificationSettings", () => {
  test("lists every unset or blank setting in display order", () => {
    expect(missingSenderIdentificationSettings(EMPTY_SENDER_IDENTIFICATION)).toEqual([
      "sender_business_name",
      "sender_mailing_address",
      "sender_contact",
    ]);
    expect(
      missingSenderIdentificationSettings({ ...COMPLETE, sender_mailing_address: "  " }),
    ).toEqual(["sender_mailing_address"]);
    expect(missingSenderIdentificationSettings(COMPLETE)).toEqual([]);
  });
});

describe("formatSenderIdentification", () => {
  test("joins the name, each address line and the contact", () => {
    expect(
      formatSenderIdentification({
        ...COMPLETE,
        sender_mailing_address: " 1 Example Road \r\n\nExample City, NS  A0A 0A0 ",
      }),
    ).toBe("Example Widgets\n1 Example Road\nExample City, NS  A0A 0A0\nhello@example.com");
  });

  test("skips unset settings and is null when none is set", () => {
    expect(
      formatSenderIdentification({ ...EMPTY_SENDER_IDENTIFICATION, sender_contact: "hello@example.com" }),
    ).toBe("hello@example.com");
    expect(formatSenderIdentification(EMPTY_SENDER_IDENTIFICATION)).toBeNull();
  });
});

describe("evaluateMailingListSendCompliance", () => {
  test("refuses a real send to a public list while any setting is missing", () => {
    expect(
      evaluateMailingListSendCompliance({
        listIsPublic: true,
        dryRun: false,
        settings: { ...COMPLETE, sender_contact: null },
      }),
    ).toEqual({ refused: true, missing: ["sender_contact"] });
  });

  test("lets a public list's dry run through but reports what is missing", () => {
    expect(
      evaluateMailingListSendCompliance({
        listIsPublic: true,
        dryRun: true,
        settings: EMPTY_SENDER_IDENTIFICATION,
      }),
    ).toEqual({
      refused: false,
      missing: ["sender_business_name", "sender_mailing_address", "sender_contact"],
    });
  });

  test("never refuses a private list", () => {
    expect(
      evaluateMailingListSendCompliance({
        listIsPublic: false,
        dryRun: false,
        settings: EMPTY_SENDER_IDENTIFICATION,
      }).refused,
    ).toBe(false);
  });

  test("lets a public list send once every setting is set", () => {
    expect(
      evaluateMailingListSendCompliance({ listIsPublic: true, dryRun: false, settings: COMPLETE }),
    ).toEqual({ refused: false, missing: [] });
  });
});

describe("describeMissingSenderIdentification", () => {
  test("names the missing settings and where to set them", () => {
    const message = describeMissingSenderIdentification(["sender_mailing_address", "sender_contact"]);
    expect(message).toContain("mailing address");
    expect(message).toContain("contact");
    expect(message).toContain("/admin/settings");
  });
});
