import "server-only";

import type { ReactElement } from "react";
import { MailingListRegistry } from "@/lib/mail-db";
import type { MailingListSubscriberStatus } from "@/lib/mail-db";
import { listSubscriberStatuses } from "@/lib/mail-db/mailing-list-membership";
import type { MailingListDefinition } from "@/lib/mailing-list-definition";
import { withAdminServerComponentRouteGuard } from "@/lib/withAdminRouteGuard";
import SubscribersClientView from "./subscribers-client-view";
import { connection } from "next/server";

export default async function SubscribersPage({
  params,
}: PageProps<"/admin/subscribers/[mailing_list_id]">): Promise<ReactElement> {
  await connection();

  const { mailing_list_id } = await params;

  return await withAdminServerComponentRouteGuard(
    async function SubscribersServerComponent({ dbh }): Promise<ReactElement> {
      const mailRegistry = new MailingListRegistry(dbh);

      let subscribers: MailingListSubscriberStatus[] = [];
      let loadError: string | null = null;
      let mailingListName: string = mailing_list_id;

      try {
        subscribers = listSubscriberStatuses(
          await mailRegistry.getMailingListMembership(mailing_list_id),
        );
      } catch (e: unknown) {
        console.error("Failed to load subscribers: ", e);
        loadError = "Failed to load this mailing list's subscribers!";
      }

      try {
        const match: MailingListDefinition =
          await mailRegistry.getMailingList(mailing_list_id);
        if (match) {
          mailingListName = match.name;
        }
      } catch (e: unknown) {
        console.error("Failed to load mailing list name: ", e);
      }

      return (
        <SubscribersClientView
          mailing_list_id={mailing_list_id}
          mailing_list_name={mailingListName}
          subscribers={subscribers}
          loadError={loadError}
        />
      );
    },
    { next_href: `/admin/subscribers/${encodeURIComponent(mailing_list_id)}` },
  );
}
