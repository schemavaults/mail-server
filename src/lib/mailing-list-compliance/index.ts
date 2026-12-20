// CASL compliance for mailing lists: sender identification, the list
// footer, personal unsubscribe links, one email per member, consent records
// and re-confirmation of older members. Every module here is pure and
// dependency-free; the database work lives in the mail-db registries and the
// send path in @/lib/send-request.
export * from "./sender-identification";
export * from "./unsubscribe-links";
export * from "./mailing-list-footer";
export * from "./per-recipient-delivery";
export * from "./consent";
export * from "./reconfirmation";
