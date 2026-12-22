import "server-only";

import { serveOperations } from "@/lib/api/app";
import { getAppIcon } from "./operations";

export const { GET } = serveOperations({ GET: getAppIcon });
