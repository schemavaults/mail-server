import { describe, expect, test } from "bun:test";
import {
  isWellFormedUnsubscribeToken,
  listUnsubscribeHeaders,
  oneClickUnsubscribeUrl,
  unsubscribePageUrl,
} from "../unsubscribe-links";

/** A token as generateConfirmationToken() issues it: 32 random bytes, unpadded base64url. */
function issueToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

describe("isWellFormedUnsubscribeToken", () => {
  test("accepts issued tokens", () => {
    for (let i = 0; i < 50; i++) {
      expect(isWellFormedUnsubscribeToken(issueToken())).toBe(true);
    }
  });

  test("refuses anything else before any lookup", () => {
    expect(isWellFormedUnsubscribeToken("")).toBe(false);
    expect(isWellFormedUnsubscribeToken("short")).toBe(false);
    expect(isWellFormedUnsubscribeToken(`${issueToken()}x`)).toBe(false);
    expect(isWellFormedUnsubscribeToken("a".repeat(42) + "=")).toBe(false);
    expect(isWellFormedUnsubscribeToken(undefined)).toBe(false);
    expect(isWellFormedUnsubscribeToken(42)).toBe(false);
  });
});

describe("unsubscribe URLs", () => {
  test("point at the confirm page and the one-click endpoint with the token", () => {
    const token = "A".repeat(43);
    expect(unsubscribePageUrl("https://mail.example.com", token)).toBe(
      `https://mail.example.com/mailing-lists/unsubscribe?token=${token}`,
    );
    expect(oneClickUnsubscribeUrl("https://mail.example.com/", token)).toBe(
      `https://mail.example.com/api/mailing-lists/unsubscribe/one-click?token=${token}`,
    );
  });
});

describe("listUnsubscribeHeaders", () => {
  test("offer an https one-click target only (RFC 8058)", () => {
    expect(listUnsubscribeHeaders("https://mail.example.com/api/x?token=t")).toEqual({
      "List-Unsubscribe": "<https://mail.example.com/api/x?token=t>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });
});
