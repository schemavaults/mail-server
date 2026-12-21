import "server-only";

import type { ReactElement } from "react";
import { connection } from "next/server";
import { withAdminServerComponentRouteGuard } from "@/lib/withAdminRouteGuard";
import {
  DeploymentSettingsRegistry,
  WebPushSettingsRegistry,
  type DeploymentSettings,
  type WebPushConfiguration,
} from "@/lib/mail-db";
import SettingsClientView from "./settings-client-view";

/**
 * Deployment-wide settings: the default time zone the admin pages show
 * times in and /admin/email-traffic groups traffic by, the sender
 * identification mailing-list emails carry (CASL), and the Web Push (VAPID)
 * configuration push notifications need.
 */
export default async function AdminSettingsPage(): Promise<ReactElement> {
  await connection();

  return await withAdminServerComponentRouteGuard(
    async function AdminSettingsServerComponent({
      dbh,
    }): Promise<ReactElement> {
      let settings: DeploymentSettings | null = null;
      let loadError: string | null = null;
      try {
        settings = await new DeploymentSettingsRegistry(dbh).getSettings();
      } catch (e: unknown) {
        console.error("Failed to load the deployment settings: ", e);
        loadError = "Failed to load the deployment settings!";
      }

      let pushConfiguration: WebPushConfiguration | null = null;
      try {
        pushConfiguration = await new WebPushSettingsRegistry(
          dbh,
        ).getConfiguration();
      } catch (e: unknown) {
        console.error("Failed to load the push notification settings: ", e);
      }

      return (
        <SettingsClientView
          initialSettings={settings}
          initialPushConfiguration={pushConfiguration}
          loadError={loadError}
        />
      );
    },
    { next_href: "/admin/settings" },
  );
}
