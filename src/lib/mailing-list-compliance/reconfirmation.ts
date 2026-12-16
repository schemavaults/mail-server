// Asking a list's older members to confirm their subscription.
//
// Members who joined before double opt-in (or before consent was recorded)
// have no consent record. An administrator can email them the confirmation
// request (POST /api/mailing-lists/reconfirm); a member who confirms gets a
// consent record, and nobody is removed automatically. This module decides
// who a run emails. Dependency-free and pure, so it is unit tested directly.

/** How long a re-confirmation link stays valid. */
export const RECONFIRMATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** A list member, as far as re-confirmation is concerned. */
export interface ReconfirmationCandidate {
  email: string;
  /** When the member confirmed (Unix ms); null/undefined = no consent record. */
  consent_confirmed_at?: number | null;
}

/** An earlier confirmation request to an address on the list. */
export interface OutstandingConfirmationRequest {
  email: string;
  expires_at: number;
  confirmed_at: number | null;
}

export interface ReconfirmationPlan {
  /** Members this run emails, at most `limit`, in member order. */
  to_email: string[];
  /** Active members without a consent record. */
  without_consent_count: number;
  /** Of those, members with an unexpired request already outstanding (skipped). */
  already_requested_count: number;
  /** Members still to email after this run (call again for the next batch). */
  remaining_count: number;
}

/**
 * Picks the members to email: active members without a consent record,
 * skipping any with an unexpired, unconfirmed request (so running it twice
 * does not email anyone twice), at most `limit` per run.
 */
export function planReconfirmation(input: {
  members: readonly ReconfirmationCandidate[];
  outstandingRequests: readonly OutstandingConfirmationRequest[];
  now: number;
  limit: number;
}): ReconfirmationPlan {
  const pending = new Set<string>();
  for (const request of input.outstandingRequests) {
    if (request.confirmed_at === null && request.expires_at > input.now) {
      pending.add(request.email.toLowerCase());
    }
  }

  const withoutConsent = input.members.filter(
    (member) =>
      member.consent_confirmed_at === null ||
      member.consent_confirmed_at === undefined,
  );
  const eligible = withoutConsent.filter(
    (member) => !pending.has(member.email.toLowerCase()),
  );
  const to_email = eligible
    .slice(0, Math.max(0, input.limit))
    .map((member) => member.email);

  return {
    to_email,
    without_consent_count: withoutConsent.length,
    already_requested_count: withoutConsent.length - eligible.length,
    remaining_count: eligible.length - to_email.length,
  };
}
