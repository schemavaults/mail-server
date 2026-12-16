// A send to a mailing list goes out as one email per member, so no member
// ever sees another member's address. This module runs those deliveries
// one after another and keeps going when one fails, so a failure halfway
// through never leaves the rest of the list unsent and never stops the
// caller from learning who was reached.
//
// Dependency-free and pure (delivery and waiting are injected), so it is
// unit tested directly.

/** One member whose email failed. */
export interface FailedRecipientDelivery {
  email: string;
  /** The transport's error message. */
  error: string;
}

export interface PerRecipientDeliverySummary {
  /** How many members a delivery was attempted for. */
  recipient_count: number;
  /** How many the transport accepted. */
  delivered_count: number;
  failed: FailedRecipientDelivery[];
}

/**
 * Pause between two deliveries. Keeps a list send under Resend's default API
 * rate limit (a couple of requests per second); at the per-send recipient
 * cap of 50 a list send takes under half a minute.
 */
export const DEFAULT_DELIVERY_INTERVAL_MS = 550;

export interface DeliverToEachRecipientOptions {
  /** Pause between deliveries; default DEFAULT_DELIVERY_INTERVAL_MS. */
  intervalMs?: number;
  /** How to wait (injected by tests). */
  sleep?: (ms: number) => Promise<void>;
}

function describeError(e: unknown): string {
  if (e instanceof Error && e.message.length > 0) return e.message;
  if (typeof e === "string" && e.length > 0) return e;
  return "An unknown error occurred while sending the email.";
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Delivers to each recipient in turn, each with its own call to `deliver`
 * (which sends an email addressed to that recipient only). A failure is
 * recorded and the next recipient is tried.
 */
export async function deliverToEachRecipient(
  recipients: readonly string[],
  deliver: (recipient: string, index: number) => Promise<void>,
  options: DeliverToEachRecipientOptions = {},
): Promise<PerRecipientDeliverySummary> {
  const intervalMs = options.intervalMs ?? DEFAULT_DELIVERY_INTERVAL_MS;
  const sleep = options.sleep ?? defaultSleep;

  let delivered_count = 0;
  const failed: FailedRecipientDelivery[] = [];
  for (const [index, recipient] of recipients.entries()) {
    if (index > 0 && intervalMs > 0) await sleep(intervalMs);
    try {
      await deliver(recipient, index);
      delivered_count += 1;
    } catch (e: unknown) {
      failed.push({ email: recipient, error: describeError(e) });
    }
  }
  return { recipient_count: recipients.length, delivered_count, failed };
}

/** The one-line outcome of a list send, without any member's address. */
export function describeDeliverySummary(
  counts: {
    recipient_count: number;
    delivered_count: number;
    failed_count: number;
  },
  mailingListName: string,
): string {
  const { recipient_count, delivered_count, failed_count } = counts;
  const members = `member${recipient_count === 1 ? "" : "s"}`;
  if (failed_count === 0) {
    return `Sent to ${delivered_count} ${members} of the mailing list '${mailingListName}', one email each.`;
  }
  return `Sent to ${delivered_count} of ${recipient_count} ${members} of the mailing list '${mailingListName}', one email each; ${failed_count} could not be sent (see the email send log).`;
}
