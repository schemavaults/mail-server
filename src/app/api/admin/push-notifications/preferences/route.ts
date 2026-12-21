import "server-only";

import { serveOperations } from "@/lib/api/app";
import {
  getPushNotificationPreferences,
  updatePushNotificationPreferences,
} from "./operations";

export const { GET, PATCH } = serveOperations({
  GET: getPushNotificationPreferences,
  PATCH: updatePushNotificationPreferences,
});
