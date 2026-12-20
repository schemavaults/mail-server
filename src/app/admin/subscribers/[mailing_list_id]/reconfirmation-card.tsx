"use client";

import { useState, useTransition, type ReactElement } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  useToast,
} from "@schemavaults/ui";
import { useAuth } from "@schemavaults/auth-react-provider";
import { useRouter } from "next/navigation";
import { useMailAppId } from "@/contexts/MailAppIdContext";
import reconfirmMailingListMembers from "@/lib/client-mail-db-actions/reconfirmMailingListMembers";
import type { ReconfirmMailingListMembersResult } from "@/app/api/mailing-lists/reconfirm/reconfirm-request-body-schema";

export interface ReconfirmationCardProps {
  mailing_list_id: string;
  /** Active members with no consent record. */
  withoutConsentCount: number;
}

/**
 * Asks the list's active members without a consent record to confirm
 * their subscription: a dry run first shows who would be emailed, then
 * "Send requests" emails the next batch.
 */
export function ReconfirmationCard({
  mailing_list_id,
  withoutConsentCount,
}: ReconfirmationCardProps): ReactElement {
  const { toast } = useToast();
  const auth = useAuth();
  const appId = useMailAppId();
  const router = useRouter();
  const [preview, setPreview] =
    useState<ReconfirmMailingListMembersResult | null>(null);
  const [isRunning, startRunTransition] = useTransition();
  const [runningDryRun, setRunningDryRun] = useState<boolean>(true);

  function run(dryRun: boolean) {
    if (!auth.ready || !auth.client.current) {
      toast({
        variant: "destructive",
        title: "Auth not ready",
        description: "Auth client is not ready yet — please try again.",
      });
      return;
    }
    const authClient = auth.client.current;
    setRunningDryRun(dryRun);
    startRunTransition(async () => {
      try {
        const { result, message } = await reconfirmMailingListMembers(
          { mailing_list_id, dryRun },
          authClient,
          appId,
        );
        if (dryRun) {
          setPreview(result);
          return;
        }
        setPreview(null);
        toast({
          title: "Confirmation requests sent",
          description: message,
        });
        router.refresh();
      } catch (e: unknown) {
        console.error("Failed to ask members to confirm: ", e);
        toast({
          variant: "destructive",
          title: dryRun
            ? "Failed to check who would be asked"
            : "Failed to send the confirmation requests",
          description:
            e instanceof Error ? e.message : "An unknown error occurred.",
        });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Ask members to confirm</CardTitle>
        <CardDescription>
          {withoutConsentCount} active member
          {withoutConsentCount !== 1 ? "s have" : " has"} no consent record
          (they joined before subscriptions were confirmed by email). Emailing
          them a confirmation request lets them confirm, which records their
          consent; nobody is removed. Each run emails the next batch, one
          email per member, and skips anyone already asked in the last 30
          days.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {preview !== null ? (
          <div className="flex flex-col gap-1 text-sm">
            <p>
              This run would email{" "}
              <span className="font-medium">{preview.to_email_count}</span>{" "}
              member{preview.to_email_count !== 1 ? "s" : ""}
              {preview.already_requested_count > 0
                ? ` (${preview.already_requested_count} already asked and waiting)`
                : ""}
              {preview.remaining_count > 0
                ? `; ${preview.remaining_count} would be left for a later run`
                : ""}
              .
            </p>
            {preview.missing_sender_identification.length > 0 ? (
              <p className="text-amber-600 dark:text-amber-400">
                Sender identification not set:{" "}
                {preview.missing_sender_identification.join(", ")}. Set it at
                /admin/settings first; a public list can&apos;t be asked until
                it is.
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-row flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => run(true)}
            disabled={isRunning}
          >
            {isRunning && runningDryRun ? "Checking…" : "Preview (dry run)"}
          </Button>
          <Button
            onClick={() => run(false)}
            disabled={
              isRunning || preview === null || preview.to_email_count === 0
            }
          >
            {isRunning && !runningDryRun
              ? "Sending…"
              : preview === null
                ? "Send requests"
                : `Send ${preview.to_email_count} request${preview.to_email_count !== 1 ? "s" : ""}`}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default ReconfirmationCard;
