import "server-only";

import { serveOperations } from "@/lib/api/app";
import { reconfirmMailingListMembers } from "./operations";

export const { POST } = serveOperations({ POST: reconfirmMailingListMembers });
