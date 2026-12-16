import "server-only";

import { serveOperations } from "@/lib/api/app";
import { unsubscribeWithToken } from "./operations";

export const { POST } = serveOperations({ POST: unsubscribeWithToken });
