"use client";

import { useState, useTransition, type ReactElement } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
  useToast,
} from "@schemavaults/ui";
import type { ISchemaVaultsAuthClient } from "@schemavaults/auth-react-provider";
import type { ApiServerId } from "@schemavaults/app-definitions";
import type { DeploymentSettings } from "@/lib/mail-db/deployment-settings-table";
import updateDeploymentSettings from "@/lib/client-mail-db-actions/updateDeploymentSettings";
import {
  missingSenderIdentificationSettings,
  SENDER_IDENTIFICATION_SETTING_LABELS,
  settingValue,
  type SenderIdentificationSettingName,
} from "@/lib/mailing-list-compliance/sender-identification";

/** E.g. "Not set yet: mailing address, contact. Public lists can't be sent to until they are." */
function describeMissing(
  missing: readonly SenderIdentificationSettingName[],
): string {
  const labels = missing.map(
    (name) => SENDER_IDENTIFICATION_SETTING_LABELS[name],
  );
  return `Not set yet: ${labels.join(", ")}. Public mailing lists can't be sent to until every one is set.`;
}

export interface SenderIdentificationCardProps {
  /** Null when the server failed to load them. */
  settings: DeploymentSettings | null;
  onSaved: (settings: DeploymentSettings) => void;
  getAuthClient: () => ISchemaVaultsAuthClient | null;
  appId: ApiServerId;
}

/**
 * The sender identification every mailing-list email's footer and every
 * subscription confirmation request carries (CASL). Real sends to public
 * mailing lists are refused until all three are set.
 */
export function SenderIdentificationCard({
  settings,
  onSaved,
  getAuthClient,
  appId,
}: SenderIdentificationCardProps): ReactElement {
  const { toast } = useToast();
  const [businessName, setBusinessName] = useState<string>(
    settings?.sender_business_name ?? "",
  );
  const [mailingAddress, setMailingAddress] = useState<string>(
    settings?.sender_mailing_address ?? "",
  );
  const [contact, setContact] = useState<string>(
    settings?.sender_contact ?? "",
  );
  const [isSaving, startSaveTransition] = useTransition();

  const dirty =
    settings !== null &&
    (settingValue(businessName) !== settingValue(settings.sender_business_name) ||
      settingValue(mailingAddress) !==
        settingValue(settings.sender_mailing_address) ||
      settingValue(contact) !== settingValue(settings.sender_contact));
  const missing =
    settings === null ? [] : missingSenderIdentificationSettings(settings);

  function save() {
    const authClient = getAuthClient();
    if (!authClient) {
      toast({
        variant: "destructive",
        title: "Auth not ready",
        description: "Auth client is not ready yet — please try again.",
      });
      return;
    }
    startSaveTransition(async () => {
      try {
        const updated = await updateDeploymentSettings(
          {
            sender_business_name: settingValue(businessName),
            sender_mailing_address: settingValue(mailingAddress),
            sender_contact: settingValue(contact),
          },
          authClient,
          appId,
        );
        onSaved(updated);
        setBusinessName(updated.sender_business_name ?? "");
        setMailingAddress(updated.sender_mailing_address ?? "");
        setContact(updated.sender_contact ?? "");
        toast({
          title: "Sender identification saved",
          description:
            missingSenderIdentificationSettings(updated).length === 0
              ? "Mailing-list emails now identify the sender."
              : describeMissing(missingSenderIdentificationSettings(updated)),
        });
      } catch (e: unknown) {
        console.error("Failed to save the sender identification: ", e);
        toast({
          variant: "destructive",
          title: "Failed to save the sender identification",
          description:
            e instanceof Error
              ? e.message
              : "An unknown error occurred while saving the settings.",
        });
      }
    });
  }

  const disabled = settings === null || isSaving;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Sender identification</CardTitle>
        <CardDescription>
          Who mailing-list emails come from. Every email sent to a mailing
          list ends with these details and an unsubscribe link, and
          subscription confirmation requests show them too, as Canada&apos;s
          anti-spam law (CASL) requires. Sending to a public mailing list is
          refused until all three are set; private lists and dry runs keep
          working.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="sender_business_name">Business or sender name</Label>
          <Input
            id="sender_business_name"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            maxLength={200}
            disabled={disabled}
            className="sm:max-w-md"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sender_mailing_address">Mailing address</Label>
          <Textarea
            id="sender_mailing_address"
            value={mailingAddress}
            onChange={(e) => setMailingAddress(e.target.value)}
            maxLength={500}
            rows={3}
            disabled={disabled}
            className="sm:max-w-md"
          />
          <p className="text-xs text-muted-foreground">
            A postal address that is valid for at least 60 days after each
            send. Put each line on its own line.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sender_contact">Contact</Label>
          <Input
            id="sender_contact"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            maxLength={320}
            disabled={disabled}
            className="sm:max-w-md"
          />
          <p className="text-xs text-muted-foreground">
            An email address, phone number or website where recipients can
            reach you.
          </p>
        </div>

        {missing.length > 0 ? (
          <p className="text-sm text-amber-600 dark:text-amber-400">
            {describeMissing(missing)}
          </p>
        ) : null}

        <div>
          <Button onClick={save} disabled={!dirty || isSaving}>
            {isSaving ? "Saving…" : "Save"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default SenderIdentificationCard;
