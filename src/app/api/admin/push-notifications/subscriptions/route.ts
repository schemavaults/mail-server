import "server-only";

import { serveOperations } from "@/lib/api/app";
import { listPushSubscriptions, savePushSubscription } from "./operations";

export const { GET, POST } = serveOperations({
  GET: listPushSubscriptions,
  POST: savePushSubscription,
});
