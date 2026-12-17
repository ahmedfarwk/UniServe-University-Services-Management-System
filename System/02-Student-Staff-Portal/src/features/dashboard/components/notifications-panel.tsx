import Link from "next/link";
import { BellOff } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { formatAge, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { DashboardNotification } from "../student-dashboard";

/** The newest updates about the student's own requests, unread ones first in weight. */
export function NotificationsPanel({
  notifications,
  unreadCount,
  asOf,
}: {
  notifications: DashboardNotification[];
  unreadCount: number;
  asOf: Date;
}) {
  return (
    <Panel aria-labelledby="updates-title">
      <Panel.Header
        title={<span id="updates-title">Notifications</span>}
        description={
          unreadCount === 0 ? "You’re all caught up." : `${formatNumber(unreadCount)} unread`
        }
      >
        {unreadCount > 0 ? (
          <span
            data-testid="unread-count"
            className="grid h-7 min-w-7 place-items-center rounded-full bg-petrol-700 px-2 text-small font-bold text-white tabular-nums"
          >
            <span aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span>
            <span className="sr-only">{`${unreadCount} unread`}</span>
          </span>
        ) : null}
      </Panel.Header>
      {notifications.length === 0 ? (
        <EmptyState icon={BellOff} title="No notifications yet" className="py-8">
          You’ll get a notification here when staff change a request’s status or reply.
        </EmptyState>
      ) : (
        <ul>
          {notifications.map((n) => (
            <li
              key={n.id}
              data-unread={!n.isRead || undefined}
              className="group relative flex gap-3 border-b border-line px-5 py-3.5 last:border-b-0 hover:bg-paper/60"
            >
              <span
                aria-hidden="true"
                className={cn("mt-2 size-2 shrink-0 rounded-full", !n.isRead && "bg-petrol-700")}
              />
              <div className="min-w-0 text-small">
                <p
                  className={cn(
                    "break-words",
                    n.isRead ? "text-ink-muted" : "font-semibold text-ink",
                  )}
                >
                  {/* Opening the request marks its notifications read; no prefetch, so a
                      notification is read only when the student really opens it. */}
                  <Link
                    href={`/requests/${n.requestNumber}`}
                    prefetch={false}
                    className="outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700 focus-visible:after:ring-inset"
                  >
                    {n.isRead ? null : <span className="sr-only">Unread: </span>}
                    {n.message}
                  </Link>
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-2 text-caption text-ink-muted">
                  <Code>{n.requestNumber}</Code>
                  <span>{formatAge(n.createdAt.toISOString(), asOf.toISOString())}</span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="border-t border-line px-5 py-2">
        <Link
          href="/notifications"
          className="inline-flex min-h-11 items-center text-small font-semibold text-petrol-700 underline-offset-2 hover:underline"
        >
          See all notifications
        </Link>
      </div>
    </Panel>
  );
}
