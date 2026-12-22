import "server-only";

import { serveOperations } from "@/lib/api/app";
import {
  getWebPushConfiguration,
  removeWebPushConfiguration,
  updateWebPushConfiguration,
} from "./operations";

export const { GET, PUT, DELETE } = serveOperations({
  GET: getWebPushConfiguration,
  PUT: updateWebPushConfiguration,
  DELETE: removeWebPushConfiguration,
});
