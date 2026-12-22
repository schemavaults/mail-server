"use client";

import {
  useEffect,
  useState,
  useTransition,
  type ReactElement,
} from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
  useToast,
} from "@schemavaults/ui";
import {
  useAuth,
  type ISchemaVaultsAuthClient,
} from "@schemavaults/auth-react-provider";
import { Bell, BellOff, Send, Trash2 } from "lucide-react";
import { Nav } from "@/components/Nav";
import { ConfirmButton } from "@/components/ConfirmButton";
import { useMailAppId } from "@/contexts/MailAppIdContext";
import { useTimestampFormatters } from "@/contexts/DeploymentTimeZoneContext";
import type { PushSubscriptionSummary } from "@/lib/mail-db/push-subscriptions-table";
import type { PushNotificationPreferences } from "@/lib/push-notifications/preferences";
import {
  describeThisDevice,
  getCurrentPushSubscription,
  getPushSupport,
  readThisDeviceRecord,
  subscribeThisBrowser,
  toSavePushSubscriptionBody,
  writeThisDeviceRecord,
  type PushSupport,
} from "@/lib/pwa/browser-push";
import {
  listPushSubscriptions,
  removePushSubscription,
  savePushSubscription,
  sendTestPushNotification,
} from "@/lib/client-mail-db-actions/pushNotifications";
import MailingListJoinsCard from "./mailing-list-joins-card";
import InstallAppCard from "./install-app-card";

export interface NotificationsPageData {
  /** Null while push notifications are not configured for the deployment. */
  vapid_public_key: string | null;
  devices: PushSubscriptionSummary[];
  preferences: PushNotificationPreferences;
  mailing_lists: { mailing_list_id: string; name: string }[];
}

export interface NotificationsClientViewProps {
  /** Null when the server failed to load the page's data. */
  initialData: NotificationsPageData | null;
}

type PermissionState = NotificationPermission | "unknown";

const UNSUPPORTED_MESSAGES: Record<
  Exclude<PushSupport, { supported: true }>["reason"],
  string
> = {
  "insecure-context":
    "Push notifications need a secure (https) connection to this server.",
  unsupported: "This browser cannot receive push notifications.",
  "ios-not-installed":
    "On iPhone and iPad, notifications work in the installed app only: add this app to your Home Screen (below), open it from there, and turn notifications on in it.",
};

export default function NotificationsClientView({
  initialData,
}: NotificationsClientViewProps): ReactElement {
  const { toast } = useToast();
  const auth = useAuth();
  const appId = useMailAppId();
  const { formatDateTime } = useTimestampFormatters();

  const vapidPublicKey = initialData?.vapid_public_key ?? null;
  const [devices, setDevices] = useState<PushSubscriptionSummary[]>(
    initialData?.devices ?? [],
  );
  // What this browser supports and allows, known after mount.
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [permission, setPermission] = useState<PermissionState>("unknown");
  const [thisDeviceId, setThisDeviceId] = useState<string | null>(null);
  const [isBusy, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    const detected = getPushSupport();
    setSupport(detected);
    setPermission(
      "Notification" in window ? Notification.permission : "unknown",
    );
    if (!detected.supported) return;
    void (async () => {
      const record = readThisDeviceRecord();
      const subscription = await getCurrentPushSubscription().catch(
        () => null,
      );
      if (cancelled) return;
      setThisDeviceId(
        record && subscription && subscription.endpoint === record.endpoint
          ? record.push_subscription_id
          : null,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const thisDeviceOn =
    permission === "granted" &&
    thisDeviceId !== null &&
    devices.some((device) => device.push_subscription_id === thisDeviceId);

  function getAuthClient(): ISchemaVaultsAuthClient | null {
    if (!auth.ready || !auth.client.current) {
      toast({
        variant: "destructive",
        title: "Auth not ready",
        description: "Auth client is not ready yet — please try again.",
      });
      return null;
    }
    return auth.client.current;
  }

  function toastError(title: string, e: unknown) {
    console.error(`${title}: `, e);
    toast({
      variant: "destructive",
      title,
      description: e instanceof Error ? e.message : "An unknown error occurred.",
    });
  }

  function turnOnThisDevice() {
    if (!vapidPublicKey) return;
    const authClient = getAuthClient();
    if (!authClient) return;
    startTransition(async () => {
      try {
        // Asked first, while the click still counts as a user gesture.
        const result = await Notification.requestPermission();
        setPermission(result);
        if (result !== "granted") {
          toast({
            variant: "destructive",
            title: "Notifications are blocked",
            description:
              "Allow notifications for this site in your browser's settings, then try again.",
          });
          return;
        }
        const subscription = await subscribeThisBrowser(vapidPublicKey);
        const saved = await savePushSubscription(
          toSavePushSubscriptionBody(subscription, describeThisDevice()),
          authClient,
          appId,
        );
        writeThisDeviceRecord({
          push_subscription_id: saved.push_subscription_id,
          endpoint: subscription.endpoint,
        });
        setThisDeviceId(saved.push_subscription_id);
        setDevices((prev) => [
          saved,
          ...prev.filter(
            (device) =>
              device.push_subscription_id !== saved.push_subscription_id,
          ),
        ]);
        toast({
          title: "Notifications are on",
          description: "This device will receive your notifications.",
        });
      } catch (e: unknown) {
        toastError("Failed to turn notifications on", e);
      }
    });
  }

  /** Removes a device on the server; this browser also unsubscribes. */
  function removeDevice(push_subscription_id: string) {
    const authClient = getAuthClient();
    if (!authClient) return;
    startTransition(async () => {
      try {
        await removePushSubscription(push_subscription_id, authClient, appId);
        setDevices((prev) =>
          prev.filter(
            (device) => device.push_subscription_id !== push_subscription_id,
          ),
        );
        if (push_subscription_id === thisDeviceId) {
          setThisDeviceId(null);
          writeThisDeviceRecord(null);
          const subscription = await getCurrentPushSubscription().catch(
            () => null,
          );
          await subscription?.unsubscribe().catch(() => false);
        }
        toast({
          title: "Device removed",
          description: "It will no longer receive your notifications.",
        });
      } catch (e: unknown) {
        toastError("Failed to remove the device", e);
      }
    });
  }

  function sendTest(push_subscription_id?: string) {
    const authClient = getAuthClient();
    if (!authClient) return;
    startTransition(async () => {
      try {
        const { data, message } = await sendTestPushNotification(
          push_subscription_id ? { push_subscription_id } : {},
          authClient,
          appId,
        );
        // The server records each delivery and removes devices their push
        // service no longer knows; show the list as it is now.
        const refreshed = await listPushSubscriptions(authClient, appId).catch(
          () => null,
        );
        if (refreshed) setDevices(refreshed.subscriptions);
        toast({
          variant: data.delivered > 0 ? "default" : "destructive",
          title:
            data.delivered > 0
              ? "Test notification sent"
              : "The test notification was not delivered",
          description: message ?? undefined,
        });
      } catch (e: unknown) {
        toastError("Failed to send the test notification", e);
      }
    });
  }

  const unsupportedMessage =
    support && !support.supported ? UNSUPPORTED_MESSAGES[support.reason] : null;

  return (
    <div
      className={cn(
        "w-full min-h-screen h-full",
        "flex flex-col justify-start items-stretch",
        "bg-background",
      )}
    >
      <Nav
        title={
          <>
            <Bell className="hidden sm:block h-5 w-5 shrink-0" />
            Notifications
          </>
        }
        backHref="/admin"
      />

      <main className="flex flex-col w-full grow">
        <section className="flex flex-col w-full grow gap-4 py-4 px-4 md:px-8 lg:px-16 xl:px-24">
          <p className="text-sm text-muted-foreground">
            Push notifications from this mail server to your devices — this
            browser, or the app installed to your home screen. Your devices
            and preferences are your own; other admins choose theirs.
          </p>

          {initialData === null ? (
            <Callout intent="caution" title="Failed to load">
              Your notification settings could not be loaded. Reload the page
              to try again.
            </Callout>
          ) : null}

          {initialData !== null && vapidPublicKey === null ? (
            <Callout intent="important" title="Push notifications are not set up">
              This deployment has no VAPID keys and subject yet, which push
              services require. An admin can set them up in{" "}
              <Link href="/admin/settings" className="underline">
                Settings
              </Link>
              .
            </Callout>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">This device</CardTitle>
              <CardDescription>
                Turn notifications on to receive them on this device. Your
                browser asks for permission first.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {unsupportedMessage ? (
                <Callout intent="note">{unsupportedMessage}</Callout>
              ) : null}
              {support?.supported && permission === "denied" ? (
                <Callout intent="warning" title="Notifications are blocked">
                  This browser blocks notifications from this site. Allow them
                  in the browser&apos;s site settings, then turn them on here.
                </Callout>
              ) : null}

              <div className="flex flex-row flex-wrap items-center gap-3">
                {thisDeviceOn ? (
                  <>
                    <Badge>On for this device</Badge>
                    <Button
                      variant="outline"
                      onClick={() => sendTest(thisDeviceId ?? undefined)}
                      disabled={isBusy}
                    >
                      <Send className="h-4 w-4" />
                      Send a test notification
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => thisDeviceId && removeDevice(thisDeviceId)}
                      disabled={isBusy}
                    >
                      <BellOff className="h-4 w-4" />
                      Turn off for this device
                    </Button>
                  </>
                ) : (
                  <Button
                    onClick={turnOnThisDevice}
                    disabled={
                      isBusy ||
                      vapidPublicKey === null ||
                      !support?.supported ||
                      permission === "denied"
                    }
                  >
                    <Bell className="h-4 w-4" />
                    {isBusy ? "Working…" : "Turn on notifications"}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Your devices</CardTitle>
              <CardDescription>
                Every device you turned notifications on in. A device whose
                push service reports it gone is removed automatically.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {devices.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No devices yet.
                </p>
              ) : (
                <ul className="flex flex-col divide-y rounded-md border">
                  {devices.map((device) => (
                    <li
                      key={device.push_subscription_id}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 p-3"
                    >
                      <div className="flex flex-col gap-1 grow min-w-0">
                        <div className="flex flex-row flex-wrap items-center gap-2">
                          <span className="font-medium">
                            {device.device_label ?? "Unnamed device"}
                          </span>
                          {device.push_subscription_id === thisDeviceId ? (
                            <Badge variant="secondary">This device</Badge>
                          ) : null}
                        </div>
                        <span className="text-xs text-muted-foreground break-words">
                          Added {formatDateTime(device.created_at)} · via{" "}
                          {device.endpoint_origin}
                          {device.last_delivered_at !== null
                            ? ` · last delivered ${formatDateTime(device.last_delivered_at)}`
                            : ""}
                        </span>
                        {device.last_failed_at !== null &&
                        (device.last_delivered_at === null ||
                          device.last_failed_at > device.last_delivered_at) ? (
                          <span className="text-xs text-red-500 break-words">
                            Last attempt failed{" "}
                            {formatDateTime(device.last_failed_at)}
                            {device.last_failure_reason
                              ? `: ${device.last_failure_reason}`
                              : ""}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-row gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => sendTest(device.push_subscription_id)}
                          disabled={isBusy || vapidPublicKey === null}
                        >
                          <Send className="h-4 w-4" />
                          Test
                        </Button>
                        <ConfirmButton
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          title="Remove this device?"
                          description={`${device.device_label ?? "This device"} will no longer receive your notifications. You can turn them on again from that device.`}
                          confirmLabel="Remove device"
                          onConfirm={() =>
                            removeDevice(device.push_subscription_id)
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                          Remove
                        </ConfirmButton>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {devices.length > 1 ? (
                <div>
                  <Button
                    variant="outline"
                    onClick={() => sendTest()}
                    disabled={isBusy || vapidPublicKey === null}
                  >
                    <Send className="h-4 w-4" />
                    Send a test notification to every device
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {initialData !== null ? (
            <MailingListJoinsCard
              initialPreferences={initialData.preferences.mailing_list_joins}
              mailingLists={initialData.mailing_lists}
              hasDevices={devices.length > 0}
              getAuthClient={getAuthClient}
              appId={appId}
            />
          ) : null}

          <InstallAppCard />
        </section>
      </main>
    </div>
  );
}
