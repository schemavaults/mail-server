import type { ApiServerId } from "@schemavaults/app-definitions";
import type { ISchemaVaultsAuthClient } from "@schemavaults/auth-react-provider";
import type {
  ReconfirmMailingListMembersRequestBody,
  ReconfirmMailingListMembersResult,
} from "@/app/api/mailing-lists/reconfirm/reconfirm-request-body-schema";

/**
 * Asks a list's members without a consent record to confirm their
 * subscription via POST /api/mailing-lists/reconfirm (or, with dryRun,
 * only counts them). Resolves to the run's result and the server's message.
 */
export async function reconfirmMailingListMembers(
  request: ReconfirmMailingListMembersRequestBody,
  auth: ISchemaVaultsAuthClient,
  app_id: ApiServerId,
): Promise<{ result: ReconfirmMailingListMembersResult; message: string }> {
  const accessToken = await auth.acquireAccessToken({
    audience: app_id,
  });
  const response = await fetch("/api/mailing-lists/reconfirm", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(request),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body === "object" &&
      !!body &&
      "message" in body &&
      typeof body.message === "string"
        ? body.message
        : "Error response while asking members to confirm their subscription!";
    throw new Error(message);
  }
  if (
    typeof body !== "object" ||
    !body ||
    !("success" in body) ||
    !body.success ||
    !("data" in body) ||
    typeof body.data !== "object" ||
    !body.data
  ) {
    throw new Error("Failed to parse the re-confirmation result from response!");
  }
  return {
    result: body.data as ReconfirmMailingListMembersResult,
    message:
      "message" in body && typeof body.message === "string" ? body.message : "",
  };
}

export default reconfirmMailingListMembers;
