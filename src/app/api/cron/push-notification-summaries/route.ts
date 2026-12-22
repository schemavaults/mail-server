import "server-only";

import { serveOperations } from "@/lib/api/app";
import {
  runPushNotificationSummaries,
  runPushNotificationSummariesPost,
} from "./operations";

export const { GET, POST } = serveOperations({
  GET: runPushNotificationSummaries,
  POST: runPushNotificationSummariesPost,
});
