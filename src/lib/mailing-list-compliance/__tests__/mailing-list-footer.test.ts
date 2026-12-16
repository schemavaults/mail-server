import { describe, expect, test } from "bun:test";
import {
  appendFooterToHtml,
  appendFooterToText,
  buildMailingListFooterHtml,
  buildMailingListFooterText,
  contactHref,
  escapeHtml,
} from "../mailing-list-footer";
import { EMPTY_SENDER_IDENTIFICATION } from "../sender-identification";

const UNSUBSCRIBE_URL = "https://mail.example.com/mailing-lists/unsubscribe?token=abc&x=1";
const SENDER = {
  sender_business_name: "Example & Sons",
  sender_mailing_address: "1 Example Road\nExample City",
  sender_contact: "hello@example.com",
};

describe("buildMailingListFooterText", () => {
  test("gives the reason, the unsubscribe link and the sender identification", () => {
    expect(
      buildMailingListFooterText({
        mailingListName: "Newsletter",
        unsubscribeUrl: UNSUBSCRIBE_URL,
        sender: SENDER,
      }),
    ).toBe(
      [
        "-- ",
        `You're receiving this email because you joined the mailing list "Newsletter".`,
        `Unsubscribe: ${UNSUBSCRIBE_URL}`,
        "",
        "Example & Sons",
        "1 Example Road",
        "Example City",
        "hello@example.com",
      ].join("\n"),
    );
  });

  test("leaves the identification out while none is set", () => {
    const text = buildMailingListFooterText({
      mailingListName: "Admins",
      unsubscribeUrl: UNSUBSCRIBE_URL,
      sender: EMPTY_SENDER_IDENTIFICATION,
    });
    expect(text.split("\n")).toHaveLength(3);
    expect(text).toContain(`Unsubscribe: ${UNSUBSCRIBE_URL}`);
  });
});

describe("buildMailingListFooterHtml", () => {
  test("escapes every value and links the unsubscribe page and contact", () => {
    const html = buildMailingListFooterHtml({
      mailingListName: `<script>"x"</script>`,
      unsubscribeUrl: UNSUBSCRIBE_URL,
      sender: SENDER,
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain(`href="https://mail.example.com/mailing-lists/unsubscribe?token=abc&amp;x=1"`);
    expect(html).toContain("<strong>Example &amp; Sons</strong>");
    expect(html).toContain("1 Example Road<br>Example City");
    expect(html).toContain(`href="mailto:hello@example.com"`);
    expect(html.startsWith("<div data-mailing-list-footer")).toBe(true);
  });

  test("shows a contact that is neither an address nor a website as text", () => {
    const html = buildMailingListFooterHtml({
      mailingListName: "Newsletter",
      unsubscribeUrl: UNSUBSCRIBE_URL,
      sender: { ...SENDER, sender_contact: "+1 555 0100" },
    });
    expect(html).toContain("+1 555 0100");
    expect(html).not.toContain("mailto:");
  });
});

describe("contactHref", () => {
  test("links email addresses and web addresses only", () => {
    expect(contactHref("hello@example.com")).toBe("mailto:hello@example.com");
    expect(contactHref("https://example.com/contact")).toBe("https://example.com/contact");
    expect(contactHref("javascript:alert(1)")).toBeNull();
    expect(contactHref("+1 555 0100")).toBeNull();
  });
});

describe("escapeHtml", () => {
  test("escapes the five significant characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });
});

describe("appendFooterToHtml", () => {
  test("puts the footer inside the body, before the last closing tag", () => {
    expect(appendFooterToHtml("<html><body><p>Hi</p></BODY></html>", "<div>F</div>")).toBe(
      "<html><body><p>Hi</p><div>F</div></BODY></html>",
    );
  });

  test("appends the footer to a fragment without a body", () => {
    expect(appendFooterToHtml("<p>Hi</p>", "<div>F</div>")).toBe("<p>Hi</p><div>F</div>");
  });
});

describe("appendFooterToText", () => {
  test("separates the footer from the message by one blank line", () => {
    expect(appendFooterToText("Hello\n\n\n", "-- \nFooter")).toBe("Hello\n\n-- \nFooter\n");
  });
});
