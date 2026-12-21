import "server-only";

import { serveOperations } from "@/lib/api/app";
import { removePushSubscription } from "./operations";

export const { DELETE } = serveOperations({ DELETE: removePushSubscription });
