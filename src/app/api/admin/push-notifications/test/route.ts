import "server-only";

import { serveOperations } from "@/lib/api/app";
import { sendTestPushNotification } from "./operations";

export const { POST } = serveOperations({ POST: sendTestPushNotification });
