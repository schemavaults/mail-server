import { z } from "@/lib/zod-openapi";

/**
 * Body of POST /api/mailing-lists/reconfirm. Client-safe, so the admin
 * subscribers page can type its request with it.
 */
export const reconfirmMailingListMembersBodySchema = z
  .object({
    mailing_list_id: z.string().uuid().openapi({
      description: "ID of the mailing list whose members to ask.",
      example: "b7d1f9c2-4a3e-4d24-9f6b-2f42f8f0a111",
    }),
    dryRun: z.boolean().optional().default(false).openapi({
      description:
        "When true, only counts who would be emailed; nothing is sent or stored.",
    }),
  })
  .strict()
  .openapi("ReconfirmMailingListMembersRequestBody");

export type ReconfirmMailingListMembersRequestBody = z.input<
  typeof reconfirmMailingListMembersBodySchema
>;

/** What a re-confirmation run did (or, for a dry run, would do). */
export const reconfirmMailingListMembersResultSchema = z
  .object({
    mailing_list_id: z.string().uuid(),
    dry_run: z.boolean(),
    without_consent_count: z.number().int().nonnegative().openapi({
      description: "Active members with no consent record.",
    }),
    already_requested_count: z.number().int().nonnegative().openapi({
      description:
        "Of those, members with an unexpired request already outstanding; skipped so nobody is emailed twice.",
    }),
    to_email_count: z.number().int().nonnegative().openapi({
      description:
        "Members this run emails (or, for a dry run, would email); at most the per-send limit.",
    }),
    emailed_count: z.number().int().nonnegative().openapi({
      description: "Requests sent (0 for a dry run).",
    }),
    failed_count: z.number().int().nonnegative().openapi({
      description:
        "Requests that could not be sent; those members are asked again by the next run.",
    }),
    remaining_count: z.number().int().nonnegative().openapi({
      description:
        "Members still to ask after this run: run it again for the next batch.",
    }),
    missing_sender_identification: z.array(z.string()).openapi({
      description:
        "Sender identification settings that are not set. A real run on a public list is refused while any is missing.",
    }),
  })
  .openapi("ReconfirmMailingListMembersResult");

export type ReconfirmMailingListMembersResult = z.infer<
  typeof reconfirmMailingListMembersResultSchema
>;
