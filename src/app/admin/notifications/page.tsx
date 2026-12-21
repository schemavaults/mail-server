import "server-only";

import type { ReactElement } from "react";
import { connection } from "next/server";
import { withAdminServerComponentRouteGuard } from "@/lib/withAdminRouteGuard";
import {
  MailingListRegistry,
  PushNotificationPreferencesRegistry,
  PushSubscriptionsRegistry,
  WebPushSettingsRegistry,
} from "@/lib/mail-db";
import NotificationsClientView, {
  type NotificationsPageData,
} from "./notifications-client-view";

/**
 * The signed-in admin's push notifications: turning them on for this device
 * (browser or installed app), their devices, a test notification, and which
 * notifications they want (mailing list sign-up summaries).
 */
export default async function AdminNotificationsPage(): Promise<ReactElement> {
  await connection();

  return await withAdminServerComponentRouteGuard(
    async function AdminNotificationsServerComponent({
      dbh,
      user,
    }): Promise<ReactElement> {
      let data: NotificationsPageData | null = null;
      try {
        const [vapid_public_key, devices, mailing_list_joins, lists] =
          await Promise.all([
            new WebPushSettingsRegistry(dbh).getPublicKey(),
            new PushSubscriptionsRegistry(dbh).listForUser(user.uid),
            new PushNotificationPreferencesRegistry(dbh).getMailingListJoins(
              user.uid,
            ),
            new MailingListRegistry(dbh).listMailingLists("all"),
          ]);
        data = {
          vapid_public_key,
          devices: [...devices],
          preferences: { mailing_list_joins },
          mailing_lists: lists.map((list) => ({
            mailing_list_id: list.mailing_list_id,
            name: list.name,
          })),
        };
      } catch (e: unknown) {
        console.error("Failed to load the notifications page: ", e);
      }

      return <NotificationsClientView initialData={data} />;
    },
    { next_href: "/admin/notifications" },
  );
}
