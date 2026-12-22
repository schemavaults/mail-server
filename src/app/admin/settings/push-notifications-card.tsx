"use client";

import { useState, useTransition, type ReactElement } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CopyButton,
  Input,
  Label,
  useToast,
} from "@schemavaults/ui";
import type { ISchemaVaultsAuthClient } from "@schemavaults/auth-react-provider";
import type { ApiServerId } from "@schemavaults/app-definitions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { useBranding } from "@/contexts/BrandingContext";
import { useTimestampFormatters } from "@/contexts/DeploymentTimeZoneContext";
import {
  UNCONFIGURED_WEB_PUSH,
  type WebPushConfiguration,
} from "@/lib/mail-db/web-push-settings-table";
import { vapidSubjectSchema } from "@/lib/web-push/vapid";
import type { UpdateWebPushConfigurationBody } from "@/app/api/admin/push-notifications/vapid/update-vapid-body-schema";
import {
  removeWebPushConfiguration,
  updateWebPushConfiguration,
} from "@/lib/client-mail-db-actions/pushNotifications";

export interface PushNotificationsCardProps {
  /** Null when the server failed to load it. */
  initialConfiguration: WebPushConfiguration | null;
  getAuthClient: () => ISchemaVaultsAuthClient | null;
  appId: ApiServerId;
}

function devices(count: number): string {
  return `${count} device${count === 1 ? "" : "s"}`;
}

/**
 * The deployment's Web Push (VAPID) configuration: the key pair browsers
 * subscribe with and push requests are signed with, and the subject (contact)
 * push services can reach the operator at. Push notifications work once both
 * are set.
 */
export function PushNotificationsCard({
  initialConfiguration,
  getAuthClient,
  appId,
}: PushNotificationsCardProps): ReactElement {
  const { toast } = useToast();
  const branding = useBranding();
  const { formatDateTime } = useTimestampFormatters();
  const [configuration, setConfiguration] =
    useState<WebPushConfiguration | null>(initialConfiguration);
  const [subject, setSubject] = useState<string>(
    initialConfiguration?.vapid_subject ?? `mailto:${branding.supportEmail}`,
  );
  const [importing, setImporting] = useState<boolean>(false);
  const [importPublicKey, setImportPublicKey] = useState<string>("");
  const [importPrivateKey, setImportPrivateKey] = useState<string>("");
  const [isSaving, startSaveTransition] = useTransition();

  const hasKeys = configuration?.vapid_public_key != null;
  const subjectCheck = vapidSubjectSchema.safeParse(subject.trim());
  const subjectError = subjectCheck.success
    ? null
    : (subjectCheck.error.issues[0]?.message ?? "Invalid subject.");
  const subjectDirty =
    configuration !== null &&
    subject.trim() !== (configuration.vapid_subject ?? "");
  const subscriptionCount = configuration?.subscription_count ?? 0;

  function save(update: UpdateWebPushConfigurationBody, onDone?: () => void) {
    const authClient = getAuthClient();
    if (!authClient) return;
    startSaveTransition(async () => {
      try {
        const { data, message } = await updateWebPushConfiguration(
          update,
          authClient,
          appId,
        );
        setConfiguration(data);
        if (data.vapid_subject) setSubject(data.vapid_subject);
        onDone?.();
        toast({
          title: data.configured
            ? "Push notifications are set up"
            : "Saved",
          description: message ?? undefined,
        });
      } catch (e: unknown) {
        console.error("Failed to save the push notification settings: ", e);
        toast({
          variant: "destructive",
          title: "Failed to save",
          description:
            e instanceof Error ? e.message : "An unknown error occurred.",
        });
      }
    });
  }

  /** The subject too, when it was changed (or not saved yet). */
  function withSubject(
    update: UpdateWebPushConfigurationBody,
  ): UpdateWebPushConfigurationBody {
    return subjectDirty && subjectCheck.success
      ? { ...update, subject: subjectCheck.data }
      : update;
  }

  function importKeys() {
    save(
      withSubject({
        keys: {
          action: "import",
          public_key: importPublicKey.trim(),
          private_key: importPrivateKey.trim(),
        },
      }),
      () => {
        setImporting(false);
        setImportPublicKey("");
        setImportPrivateKey("");
      },
    );
  }

  function turnOff() {
    const authClient = getAuthClient();
    if (!authClient) return;
    startSaveTransition(async () => {
      try {
        const message = await removeWebPushConfiguration(authClient, appId);
        setConfiguration(UNCONFIGURED_WEB_PUSH);
        toast({
          title: "Push notifications are off",
          description: message ?? undefined,
        });
      } catch (e: unknown) {
        console.error("Failed to turn push notifications off: ", e);
        toast({
          variant: "destructive",
          title: "Failed to turn push notifications off",
          description:
            e instanceof Error ? e.message : "An unknown error occurred.",
        });
      }
    });
  }

  const rotationWarning =
    subscriptionCount > 0
      ? `Every device subscribed with the current keys (${devices(subscriptionCount)}) is removed, and each admin has to turn notifications on again.`
      : "No device is subscribed yet, so nothing is lost.";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex flex-row items-center gap-2">
          Push notifications
          {configuration?.configured ? (
            <Badge>On</Badge>
          ) : (
            <Badge variant="outline">Not set up</Badge>
          )}
        </CardTitle>
        <CardDescription>
          Push services (Apple, Google, Mozilla…) accept notifications only
          from servers that identify themselves: with a VAPID key pair, which
          browsers subscribe with, and a contact (the subject) they can reach
          you at. Once both are set, each admin turns notifications on for
          their devices and chooses which they want at{" "}
          <Link href="/admin/notifications" className="underline">
            Notifications
          </Link>
          . The private key never leaves this server.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {configuration === null ? (
          <p className="text-sm text-red-500">
            The push notification settings could not be loaded.
          </p>
        ) : null}

        <div className="flex flex-col gap-2">
          <Label htmlFor="vapid-subject">Subject (contact)</Label>
          <Input
            id="vapid-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={`mailto:${branding.supportEmail}`}
            disabled={configuration === null || isSaving}
            className="w-full sm:max-w-md"
          />
          <p className="text-xs text-muted-foreground">
            A <code>mailto:</code> address or <code>https:</code> URL push
            services can contact you at if your notifications cause problems.
          </p>
          {subjectError && subject.trim() !== "" ? (
            <p className="text-sm text-red-500">{subjectError}</p>
          ) : null}
          {hasKeys && subjectDirty ? (
            <div>
              <Button
                onClick={() =>
                  subjectCheck.success &&
                  save({ subject: subjectCheck.data })
                }
                disabled={!subjectCheck.success || isSaving}
              >
                {isSaving ? "Saving…" : "Save subject"}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <Label>Key pair</Label>
          {hasKeys && configuration?.vapid_public_key ? (
            <>
              <div className="flex flex-row items-center gap-2">
                <code className="text-xs break-all rounded-md border bg-muted px-2 py-1 grow">
                  {configuration.vapid_public_key}
                </code>
                <CopyButton
                  value={configuration.vapid_public_key}
                  aria-label="Copy the VAPID public key"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Public key
                {configuration.keys_created_at !== null
                  ? `, set ${formatDateTime(configuration.keys_created_at)}`
                  : ""}
                . {devices(subscriptionCount)} subscribed.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No key pair yet. Generate one, or import a pair this deployment
              used before.
            </p>
          )}

          <div className="flex flex-row flex-wrap gap-2">
            {hasKeys ? (
              <ConfirmButton
                variant="outline"
                tone="warning"
                disabled={configuration === null || isSaving}
                title="Generate a new key pair?"
                description={rotationWarning}
                confirmLabel="Generate new keys"
                onConfirm={() => save(withSubject({ keys: { action: "generate" } }))}
              >
                Generate new keys
              </ConfirmButton>
            ) : (
              <Button
                onClick={() =>
                  save(withSubject({ keys: { action: "generate" } }))
                }
                disabled={
                  configuration === null ||
                  isSaving ||
                  (subjectDirty && !subjectCheck.success)
                }
              >
                {isSaving ? "Working…" : "Generate keys and save"}
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => setImporting((prev) => !prev)}
              disabled={configuration === null || isSaving}
            >
              {importing ? "Cancel import" : "Import keys…"}
            </Button>
          </div>

          {importing ? (
            <div className="flex flex-col gap-3 rounded-md border p-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="vapid-import-public">Public key</Label>
                <Input
                  id="vapid-import-public"
                  value={importPublicKey}
                  onChange={(e) => setImportPublicKey(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="vapid-import-private">Private key</Label>
                <Input
                  id="vapid-import-private"
                  type="password"
                  value={importPrivateKey}
                  onChange={(e) => setImportPrivateKey(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                base64url, as <code>web-push generate-vapid-keys</code> prints
                them. The pair is checked before it is saved.
              </p>
              <div>
                {hasKeys ? (
                  <ConfirmButton
                    variant="default"
                    tone="warning"
                    disabled={
                      isSaving || !importPublicKey.trim() || !importPrivateKey.trim()
                    }
                    title="Replace the key pair?"
                    description={rotationWarning}
                    confirmLabel="Import keys"
                    onConfirm={importKeys}
                  >
                    Import keys
                  </ConfirmButton>
                ) : (
                  <Button
                    onClick={importKeys}
                    disabled={
                      isSaving || !importPublicKey.trim() || !importPrivateKey.trim()
                    }
                  >
                    Import keys
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {hasKeys || configuration?.vapid_subject ? (
          <div>
            <ConfirmButton
              variant="ghost"
              disabled={configuration === null || isSaving}
              title="Turn push notifications off?"
              description={`The VAPID keys and subject are deleted and ${devices(subscriptionCount)} unsubscribed. Admins' notification preferences are kept.`}
              confirmLabel="Turn off"
              onConfirm={turnOff}
            >
              Turn push notifications off
            </ConfirmButton>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default PushNotificationsCard;
