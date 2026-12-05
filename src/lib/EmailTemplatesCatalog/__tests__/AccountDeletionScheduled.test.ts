import { describe, expect, test } from "bun:test";
import { AccountDeletionScheduled } from "../email-template-refs/AccountDeletionScheduled";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import {
  formatDaysRemaining,
  gracePeriodElapsedPercent,
} from "@/email-templates/account-deletion-scheduled";

describe("account-deletion-scheduled", () => {
  const template = new AccountDeletionScheduled();

  const minimalProps = {
    cancelDeletionUrl: "https://example.com/account/deletion/cancel",
    deletionDate: "Jan 4, 2027 09:12 UTC",
  };

  test("accepts the minimal required payload", () => {
    expect(template.validateProps(minimalProps)).toBe(true);
  });

  for (const key of ["cancelDeletionUrl", "deletionDate"] as const) {
    test(`rejects a missing '${key}'`, () => {
      const props: Record<string, unknown> = { ...minimalProps };
      delete props[key];
      expect(() => template.validateProps(props)).toThrow(
        BadEmailTemplatePropsError,
      );
    });

    test(`rejects an empty '${key}'`, () => {
      expect(() =>
        template.validateProps({ ...minimalProps, [key]: "" }),
      ).toThrow(BadEmailTemplatePropsError);
    });
  }

  test("rejects a fractional or negative day count", () => {
    expect(() =>
      template.validateProps({ ...minimalProps, daysRemaining: 2.5 }),
    ).toThrow(BadEmailTemplatePropsError);
    expect(() =>
      template.validateProps({ ...minimalProps, gracePeriodDays: -1 }),
    ).toThrow(BadEmailTemplatePropsError);
  });

  test("rejects more days remaining than the grace period is long", () => {
    expect(() =>
      template.validateProps({
        ...minimalProps,
        daysRemaining: 31,
        gracePeriodDays: 30,
      }),
    ).toThrow(BadEmailTemplatePropsError);
  });

  test("rejects a malformed deletionScope entry", () => {
    expect(() =>
      template.validateProps({
        ...minimalProps,
        deletionScope: [{ label: "" }],
      }),
    ).toThrow(BadEmailTemplatePropsError);
    expect(() =>
      template.validateProps({ ...minimalProps, deletionScope: "schemas" }),
    ).toThrow(BadEmailTemplatePropsError);
  });

  test("the plain-text version leads with the countdown and the cancel link", async () => {
    const text = await template.renderPlainTextVersion({
      ...minimalProps,
      recipientName: "Jane",
      productName: "Acme",
      accountEmail: "jane@example.com",
      daysRemaining: 23,
      gracePeriodDays: 30,
      dataExportUrl: "https://example.com/settings/data-exports",
      requestId: "del_6b19f4c2e0",
      deletionScope: [{ label: "Schemas", detail: "412 schemas" }],
    });
    expect(text).toContain("Your Acme account is scheduled for deletion.");
    expect(text).toContain("TIME LEFT TO CANCEL: 23 days");
    expect(text).toContain("(30-day grace period)");
    expect(text).toContain(
      `Keep my account: ${minimalProps.cancelDeletionUrl}`,
    );
    expect(text).toContain("  - Schemas — 412 schemas");
    expect(text).toContain("Request ID: del_6b19f4c2e0");
    expect(text).toContain("Didn't ask for this?");
  });

  test("the plain-text version falls back to the date without a day count", async () => {
    const text = await template.renderPlainTextVersion(minimalProps);
    expect(text).toContain("DELETES ON: Jan 4, 2027 09:12 UTC");
    expect(text).not.toContain("TIME LEFT TO CANCEL");
  });

  test("formatDaysRemaining pluralizes and collapses to 'today'", () => {
    expect(formatDaysRemaining(0)).toBe("today");
    expect(formatDaysRemaining(1)).toBe("1 day");
    expect(formatDaysRemaining(23)).toBe("23 days");
  });

  test("gracePeriodElapsedPercent clamps to 0–100", () => {
    expect(gracePeriodElapsedPercent(30, 30)).toBe(0);
    expect(gracePeriodElapsedPercent(23, 30)).toBe(23);
    expect(gracePeriodElapsedPercent(0, 30)).toBe(100);
    // Out-of-range inputs still produce a drawable bar.
    expect(gracePeriodElapsedPercent(45, 30)).toBe(0);
    expect(gracePeriodElapsedPercent(-5, 30)).toBe(100);
    // Nothing to draw without both numbers.
    expect(gracePeriodElapsedPercent(undefined, 30)).toBeUndefined();
    expect(gracePeriodElapsedPercent(23, undefined)).toBeUndefined();
    expect(gracePeriodElapsedPercent(23, 0)).toBeUndefined();
  });
});
