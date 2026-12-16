"use client";

import type { MailingListSubscriberStatus } from "@/lib/mail-db";
import {
  Badge,
  cn,
  SegmentedControl,
  SegmentedControlItem,
} from "@schemavaults/ui";
import { useState, type ReactElement } from "react";
import { Nav } from "@/components/Nav";
import { useTimestampFormatters } from "@/contexts/DeploymentTimeZoneContext";
import ReconfirmationCard from "./reconfirmation-card";

export interface SubscribersClientViewProps {
  mailing_list_id: string;
  mailing_list_name: string;
  /** Every subscriber of the list with its status, most recently subscribed first. */
  subscribers: readonly MailingListSubscriberStatus[];
  /** Set when the subscribers could not be loaded. */
  loadError: string | null;
}

type SubscriberFilter = "all" | MailingListSubscriberStatus["status"];

const EMPTY_FILTER_MESSAGES: Record<SubscriberFilter, string> = {
  all: "No one has subscribed to this mailing list yet.",
  active: "This mailing list has no active members.",
  unsubscribed: "No one has unsubscribed from this mailing list.",
};

export default function SubscribersClientView({
  mailing_list_id,
  mailing_list_name,
  subscribers,
  loadError,
}: SubscribersClientViewProps): ReactElement {
  const [filter, setFilter] = useState<SubscriberFilter>("all");

  const activeCount = subscribers.filter(
    (subscriber) => subscriber.status === "active",
  ).length;
  const unsubscribedCount = subscribers.length - activeCount;
  const withoutConsentCount = subscribers.filter(
    (subscriber) =>
      subscriber.status === "active" && subscriber.consent_confirmed_at == null,
  ).length;
  const counts: Record<SubscriberFilter, number> = {
    all: subscribers.length,
    active: activeCount,
    unsubscribed: unsubscribedCount,
  };
  const shown = subscribers.filter(
    (subscriber) => filter === "all" || subscriber.status === filter,
  );

  return (
    <div
      className={cn(
        "w-full min-h-screen h-full",
        "flex flex-col justify-start items-stretch",
        "bg-background",
      )}
    >
      <Nav title={`Subscribers: ${mailing_list_name}`} backHref="/" />
      <main className="flex flex-col justify-start items-stretch w-full grow flex-nowrap">
        <section
          className={cn(
            "flex flex-col w-full grow justify-start items-stretch gap-4",
            "py-4 px-4 md:px-8 lg:px-16 xl:px-24",
          )}
        >
          {loadError !== null ? (
            <p className="text-sm text-red-500">{loadError}</p>
          ) : subscribers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {EMPTY_FILTER_MESSAGES.all}
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <p className="text-sm text-foreground">
                  {activeCount} active member{activeCount !== 1 ? "s" : ""}
                  {" · "}
                  {unsubscribedCount} unsubscribed
                </p>
                <p className="text-xs text-muted-foreground">
                  Emails sent to this list reach active members only.
                  Unsubscribed addresses stay listed here, but are skipped.
                </p>
              </div>

              {withoutConsentCount > 0 ? (
                <ReconfirmationCard
                  mailing_list_id={mailing_list_id}
                  withoutConsentCount={withoutConsentCount}
                />
              ) : null}

              <SegmentedControl
                aria-label="Show subscribers"
                size="sm"
                variant="outline"
                className="self-start"
                value={filter}
                onValueChange={(value) => setFilter(value as SubscriberFilter)}
              >
                <SegmentedControlItem value="all">
                  All ({counts.all})
                </SegmentedControlItem>
                <SegmentedControlItem value="active">
                  Active ({counts.active})
                </SegmentedControlItem>
                <SegmentedControlItem value="unsubscribed">
                  Unsubscribed ({counts.unsubscribed})
                </SegmentedControlItem>
              </SegmentedControl>

              {shown.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {EMPTY_FILTER_MESSAGES[filter]}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {shown.map((subscriber) => (
                    <SubscriberRow
                      key={subscriber.email}
                      subscriber={subscriber}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function SubscriberRow({
  subscriber,
}: {
  subscriber: MailingListSubscriberStatus;
}): ReactElement {
  const { formatDate } = useTimestampFormatters();
  const unsubscribed = subscriber.status === "unsubscribed";
  return (
    <li
      className={cn(
        "w-full p-2 md:p-4",
        "flex flex-col md:flex-row md:items-center gap-2 md:justify-between",
        "border rounded-md shadow-md",
        unsubscribed ? "bg-muted/40" : "bg-card",
      )}
    >
      <div className="flex flex-row flex-wrap items-center gap-2 min-w-0">
        {unsubscribed ? (
          <Badge variant="secondary">Unsubscribed</Badge>
        ) : (
          <Badge
            variant="outline"
            className="text-green-600 dark:text-green-500"
          >
            Active
          </Badge>
        )}
        <p
          className={cn(
            "text-sm font-medium [overflow-wrap:anywhere]",
            unsubscribed ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {subscriber.email}
        </p>
        {!unsubscribed && subscriber.consent_confirmed_at == null ? (
          <Badge
            variant="outline"
            className="text-amber-600 dark:text-amber-400"
          >
            No consent record
          </Badge>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground md:text-right">
        Subscribed {formatDate(subscriber.subscribe_time)}
        {subscriber.consent_confirmed_at != null ? (
          <>
            {" · "}
            Confirmed {formatDate(subscriber.consent_confirmed_at)}
          </>
        ) : null}
        {subscriber.unsubscribe_time !== null ? (
          <>
            {" · "}
            Unsubscribed {formatDate(subscriber.unsubscribe_time)}
          </>
        ) : null}
      </p>
    </li>
  );
}
