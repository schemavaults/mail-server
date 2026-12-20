"use client";

import { useCallback, useState, type ReactElement } from "react";
import { Button } from "@schemavaults/ui";
import {
  isWellFormedUnsubscribeToken,
  ONE_CLICK_UNSUBSCRIBE_PATH,
} from "@/lib/mailing-list-compliance/unsubscribe-links";

const INVALID_LINK_MESSAGE =
  "This unsubscribe link is invalid. Please open the link from your email exactly as you received it.";

type Status =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "success"; email: string; mailingListName: string }
  | { kind: "invalid" }
  | { kind: "error"; message: string };

interface UnsubscribeClientProps {
  token: string | null;
}

export default function UnsubscribeClient({
  token,
}: UnsubscribeClientProps): ReactElement {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const linkIsValid = isWellFormedUnsubscribeToken(token);

  const handleUnsubscribe = useCallback(async () => {
    if (!isWellFormedUnsubscribeToken(token)) return;
    setStatus({ kind: "loading" });
    try {
      const res = await fetch(
        `${ONE_CLICK_UNSUBSCRIBE_PATH}?token=${encodeURIComponent(token)}`,
        { method: "POST" },
      );
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
        email?: string;
        mailing_list_name?: string;
      } | null;

      if (res.status === 200 && json?.success) {
        setStatus({
          kind: "success",
          email: json.email ?? "",
          mailingListName: json.mailing_list_name ?? "the mailing list",
        });
        return;
      }
      if (res.status === 400) {
        setStatus({ kind: "invalid" });
        return;
      }
      setStatus({
        kind: "error",
        message:
          json?.message ??
          "Something went wrong while unsubscribing. Please try again.",
      });
    } catch {
      setStatus({
        kind: "error",
        message: "Network error while unsubscribing. Please try again.",
      });
    }
  }, [token]);

  return (
    <main
      style={{
        maxWidth: 520,
        margin: "0 auto",
        padding: "48px 20px",
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      <h1 style={{ fontSize: "1.75rem", margin: "0 0 12px 0" }}>
        Unsubscribe
      </h1>

      {!linkIsValid || status.kind === "invalid" ? (
        <p className="text-muted-foreground" style={{ lineHeight: 1.6 }}>
          {INVALID_LINK_MESSAGE}
        </p>
      ) : status.kind === "success" ? (
        <p
          className="text-green-700 dark:text-green-400"
          style={{ lineHeight: 1.6 }}
        >
          {status.email ? (
            <>
              <strong>{status.email}</strong> has been unsubscribed
            </>
          ) : (
            "You have been unsubscribed"
          )}{" "}
          from <strong>{status.mailingListName}</strong>. You won't receive
          any more emails sent to this mailing list.
        </p>
      ) : (
        <>
          <p
            className="text-muted-foreground"
            style={{ lineHeight: 1.6, margin: "0 0 20px" }}
          >
            Stop receiving emails from this mailing list? You will be
            unsubscribed straight away.
          </p>
          <Button
            onClick={handleUnsubscribe}
            disabled={status.kind === "loading"}
          >
            {status.kind === "loading" ? "Unsubscribing…" : "Unsubscribe"}
          </Button>
          {status.kind === "error" ? (
            <p
              className="text-red-700 dark:text-red-400"
              style={{ lineHeight: 1.6, marginTop: 16 }}
            >
              {status.message}
            </p>
          ) : null}
        </>
      )}
    </main>
  );
}
