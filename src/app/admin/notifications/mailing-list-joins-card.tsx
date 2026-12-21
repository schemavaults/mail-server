"use client";

import { useState, useTransition, type ReactElement } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Label,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  useToast,
} from "@schemavaults/ui";
import type { ISchemaVaultsAuthClient } from "@schemavaults/auth-react-provider";
import type { ApiServerId } from "@schemavaults/app-definitions";
import { useTimestampFormatters } from "@/contexts/DeploymentTimeZoneContext";
import {
  PUSH_NOTIFICATION_FREQUENCIES,
  PUSH_NOTIFICATION_FREQUENCY_LABELS,
  pushNotificationFrequencySchema,
  type MailingListJoinsPreferences,
  type PushNotificationFrequency,
} from "@/lib/push-notifications/preferences";
import { updatePushNotificationPreferences } from "@/lib/client-mail-db-actions/pushNotifications";

export interface MailingListJoinsCardProps {
  initialPreferences: MailingListJoinsPreferences;
  mailingLists: readonly { mailing_list_id: string; name: string }[];
  /** Whether the admin has a device to receive the summaries on. */
  hasDevices: boolean;
  getAuthClient: () => ISchemaVaultsAuthClient | null;
  appId: ApiServerId;
}

type ListScope = "all" | "chosen";

function sameIds(a: readonly string[] | null, b: readonly string[] | null) {
  if (a === null || b === null) return a === b;
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}

/**
 * The mailing list sign-up summary: at most one notification per chosen
 * period, saying how many people joined (which lists), and none when nobody
 * did. Summaries replace each other on a device instead of piling up.
 */
export default function MailingListJoinsCard({
  initialPreferences,
  mailingLists,
  hasDevices,
  getAuthClient,
  appId,
}: MailingListJoinsCardProps): ReactElement {
  const { toast } = useToast();
  const { formatDateTime } = useTimestampFormatters();
  const [saved, setSaved] =
    useState<MailingListJoinsPreferences>(initialPreferences);
  const [enabled, setEnabled] = useState<boolean>(initialPreferences.enabled);
  const [frequency, setFrequency] = useState<PushNotificationFrequency>(
    initialPreferences.frequency,
  );
  const [scope, setScope] = useState<ListScope>(
    initialPreferences.mailing_list_ids === null ? "all" : "chosen",
  );
  const [chosen, setChosen] = useState<string[]>(
    initialPreferences.mailing_list_ids ?? [],
  );
  const [isSaving, startSaveTransition] = useTransition();

  const mailingListIds: string[] | null = scope === "all" ? null : chosen;
  const dirty =
    enabled !== saved.enabled ||
    frequency !== saved.frequency ||
    !sameIds(mailingListIds, saved.mailing_list_ids);
  const invalid = enabled && scope === "chosen" && chosen.length === 0;

  function toggleList(mailing_list_id: string, checked: boolean) {
    setChosen((prev) =>
      checked
        ? [...prev.filter((id) => id !== mailing_list_id), mailing_list_id]
        : prev.filter((id) => id !== mailing_list_id),
    );
  }

  function save() {
    const authClient = getAuthClient();
    if (!authClient) return;
    startSaveTransition(async () => {
      try {
        const { data, message } = await updatePushNotificationPreferences(
          {
            mailing_list_joins: {
              enabled,
              frequency,
              mailing_list_ids: mailingListIds,
            },
          },
          authClient,
          appId,
        );
        setSaved(data.mailing_list_joins);
        toast({
          title: "Preferences saved",
          description: message ?? undefined,
        });
      } catch (e: unknown) {
        console.error("Failed to save notification preferences: ", e);
        toast({
          variant: "destructive",
          title: "Failed to save your preferences",
          description:
            e instanceof Error ? e.message : "An unknown error occurred.",
        });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Mailing list sign-ups</CardTitle>
        <CardDescription>
          A summary of how many people joined your mailing lists — at most one
          notification per period you choose, and none when nobody joined. A
          new summary replaces the previous one on your device. Sign-ups are
          counted from when you turn summaries on.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-row items-center gap-3">
          <Switch
            id="mailing-list-joins-enabled"
            checked={enabled}
            onCheckedChange={setEnabled}
            disabled={isSaving}
          />
          <Label htmlFor="mailing-list-joins-enabled">
            Send me sign-up summaries
          </Label>
        </div>

        {enabled && !hasDevices ? (
          <p className="text-sm text-muted-foreground">
            Turn notifications on for at least one device (above) to receive
            them.
          </p>
        ) : null}

        <div className="flex flex-col gap-2">
          <Label htmlFor="mailing-list-joins-frequency">How often</Label>
          <Select
            value={frequency}
            onValueChange={(value) => {
              const parsed = pushNotificationFrequencySchema.safeParse(value);
              if (parsed.success) setFrequency(parsed.data);
            }}
            disabled={isSaving || !enabled}
          >
            <SelectTrigger
              id="mailing-list-joins-frequency"
              className="w-full sm:w-72"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PUSH_NOTIFICATION_FREQUENCIES.map((value) => (
                <SelectItem key={value} value={value}>
                  {PUSH_NOTIFICATION_FREQUENCY_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Which mailing lists</Label>
          <RadioGroup
            value={scope}
            onValueChange={(value) =>
              setScope(value === "chosen" ? "chosen" : "all")
            }
            disabled={isSaving || !enabled}
            className="flex flex-col gap-2"
          >
            <div className="flex flex-row items-center gap-2">
              <RadioGroupItem value="all" id="mailing-list-joins-all" />
              <Label htmlFor="mailing-list-joins-all" className="font-normal">
                Every list, including lists created later
              </Label>
            </div>
            <div className="flex flex-row items-center gap-2">
              <RadioGroupItem value="chosen" id="mailing-list-joins-chosen" />
              <Label
                htmlFor="mailing-list-joins-chosen"
                className="font-normal"
              >
                Only the lists I choose
              </Label>
            </div>
          </RadioGroup>

          {scope === "chosen" ? (
            mailingLists.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                There are no mailing lists yet.
              </p>
            ) : (
              <ul className="flex flex-col gap-2 rounded-md border p-3 max-h-72 overflow-y-auto">
                {mailingLists.map((list) => {
                  const id = `mailing-list-joins-${list.mailing_list_id}`;
                  return (
                    <li
                      key={list.mailing_list_id}
                      className="flex flex-row items-center gap-2"
                    >
                      <Checkbox
                        id={id}
                        checked={chosen.includes(list.mailing_list_id)}
                        onCheckedChange={(checked) =>
                          toggleList(list.mailing_list_id, checked === true)
                        }
                        disabled={isSaving || !enabled}
                      />
                      <Label htmlFor={id} className="font-normal">
                        {list.name}
                      </Label>
                    </li>
                  );
                })}
              </ul>
            )
          ) : null}
          {invalid ? (
            <p className="text-sm text-red-500">
              Choose at least one list, or report every list.
            </p>
          ) : null}
        </div>

        <div className="flex flex-row flex-wrap items-center gap-3">
          <Button onClick={save} disabled={!dirty || invalid || isSaving}>
            {isSaving ? "Saving…" : "Save"}
          </Button>
          {saved.last_notified_at !== null ? (
            <span className="text-xs text-muted-foreground">
              Last summary sent {formatDateTime(saved.last_notified_at)}
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
