import "server-only";

import { defineOperation } from "@/lib/api/define-operation";
import { adminAuth } from "@/lib/api/auth-schemes";
import { mailServerApiScopes } from "@/lib/mail-server-api-scopes";
import { badRequest, internalError } from "@/lib/api/errors";
import {
  dataMessageResponse,
  dataResponse,
  errorResponses,
} from "@/lib/api/responses";
import { OPENAPI_TAGS } from "@/lib/api/tags";
import { ServerlessDatabase } from "@/lib/ServerlessDatabase";
import {
  DeploymentSettingsRegistry,
  type DeploymentSettings,
} from "@/lib/mail-db";
import { deploymentSettingsSchema } from "@/lib/mail-db/deployment-settings-table";
import { settingValue } from "@/lib/mailing-list-compliance/sender-identification";
import { updateDeploymentSettingsBodySchema } from "./update-settings-body-schema";

export const getDeploymentSettings = defineOperation({
  method: "get",
  path: "/api/admin/settings",
  operationId: "getDeploymentSettings",
  tags: [OPENAPI_TAGS.adminSettings],
  summary: "Read the deployment settings",
  auth: adminAuth(mailServerApiScopes.settingsRead),
  responses: {
    200: dataResponse("The deployment settings.", deploymentSettingsSchema),
    ...errorResponses({
      500: "Failed to load the deployment settings.",
    }),
  },
  handler: async (ctx) => {
    let settings: DeploymentSettings;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      settings = await new DeploymentSettingsRegistry(dbh).getSettings();
    } catch (e: unknown) {
      console.error("Failed to load the deployment settings: ", e);
      throw internalError("Failed to load the deployment settings!");
    }
    return ctx.json(200, { success: true, data: settings });
  },
});

// Changes deployment-wide settings: the default time zone, which the admin
// pages show times in and /admin/email-traffic groups traffic by, and the
// sender identification every mailing-list email and subscription
// confirmation request carries (CASL).
export const updateDeploymentSettings = defineOperation({
  method: "patch",
  path: "/api/admin/settings",
  operationId: "updateDeploymentSettings",
  tags: [OPENAPI_TAGS.adminSettings],
  summary: "Change the deployment settings",
  description:
    "Changes the given deployment settings; omitted settings keep their values. `default_time_zone` sets the IANA time zone the admin pages show times in and email traffic is grouped by (null = each viewer's browser time zone); it must be known to both the runtime and the database. `sender_business_name`, `sender_mailing_address` and `sender_contact` identify the sender in every mailing-list email's footer and in subscription confirmation requests (null or empty unsets one); real sends to public mailing lists are refused until all three are set.",
  auth: adminAuth(mailServerApiScopes.settingsWrite),
  request: {
    body: {
      contentType: "application/json",
      schema: updateDeploymentSettingsBodySchema,
      lenientContentType: true,
    },
  },
  responses: {
    200: dataMessageResponse(
      "The updated deployment settings.",
      deploymentSettingsSchema,
    ),
    ...errorResponses({
      400: "No setting to change, or a time zone the database does not know.",
      500: "Failed to save the deployment settings.",
    }),
  },
  handler: async (ctx) => {
    const { default_time_zone } = ctx.body;
    const senderUpdate = {
      ...(ctx.body.sender_business_name !== undefined
        ? { sender_business_name: settingValue(ctx.body.sender_business_name) }
        : {}),
      ...(ctx.body.sender_mailing_address !== undefined
        ? {
            sender_mailing_address: settingValue(
              ctx.body.sender_mailing_address,
            ),
          }
        : {}),
      ...(ctx.body.sender_contact !== undefined
        ? { sender_contact: settingValue(ctx.body.sender_contact) }
        : {}),
    };
    const changesSender = Object.keys(senderUpdate).length > 0;
    if (default_time_zone === undefined && !changesSender) {
      throw badRequest("No settings to update.", "nothing_to_update");
    }

    let settings: DeploymentSettings | null;
    try {
      await using dbh = ServerlessDatabase.getAsyncResource();
      const registry = new DeploymentSettingsRegistry(dbh);
      // Traffic is grouped by this zone in SQL, so Postgres must know it.
      settings =
        default_time_zone !== undefined &&
        default_time_zone !== null &&
        !(await registry.isTimeZoneKnownToDatabase(default_time_zone))
          ? null
          : await registry.updateSettings(
              {
                ...(default_time_zone !== undefined
                  ? { default_time_zone }
                  : {}),
                ...senderUpdate,
              },
              ctx.auth.user.uid,
            );
    } catch (e: unknown) {
      console.error("Failed to save the deployment settings: ", e);
      throw internalError("Failed to save the deployment settings!");
    }
    if (settings === null) {
      throw badRequest(
        `The database does not recognise the time zone '${default_time_zone}'.`,
        "invalid_timezone",
      );
    }

    const timeZoneMessage =
      settings.default_time_zone === null
        ? "Times are now shown in each viewer's browser time zone."
        : `Times are now shown in ${settings.default_time_zone}.`;
    return ctx.json(200, {
      success: true,
      data: settings,
      message:
        default_time_zone !== undefined && !changesSender
          ? timeZoneMessage
          : changesSender && default_time_zone === undefined
            ? "Sender identification saved."
            : `Settings saved. ${timeZoneMessage}`,
    });
  },
});
