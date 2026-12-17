import type { Metadata } from "next";
import Link from "next/link";
import { BellOff } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Code } from "@/components/app/request-number";
import { RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import { listNotifications } from "@/features/notifications/notifications";
import type { Actor } from "@/lib/authz/request-rules";
import { requireCapability } from "@/lib/authz/require";
import { formatAge, formatNumber } from "@/lib/format";
import { db } from "@/lib/prisma";
import { cn } from "@/lib/utils";

import { MarkAllReadButton, MarkReadButton } from "./mark-read";

export const metadata: Metadata = { title: "Notifications" };

const address = (page: number) => (page > 1 ? `/notifications?page=${page}` : "/notifications");

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const raw = await searchParams;
  const page = typeof raw.page === "string" && /^[1-9]\d{0,5}$/.test(raw.page) ? +raw.page : 1;
  const user = await requireCapability("viewNotifications", { returnTo: address(page) });

  return (
    <RoleShell user={user} current="/notifications">
      <Notifications user={user} page={page} />
    </RoleShell>
  );
}

/** Every row here is the signed-in user's own (listNotifications is scoped to them). */
async function Notifications({ user, page }: { user: Actor; page: number }) {
  const list = await listNotifications(db, user, page);
  const asOf = new Date().toISOString();
  const staff = user.role === "STAFF";

  return (
    <>
      <PageHeader
        title="Notifications"
        description={
          staff
            ? "Updates about requests you handle: students’ replies, and changes an administrator makes. Opening a request marks its notifications as read."
            : "Updates about your requests: status changes, replies from staff and assignments. Opening a request marks its notifications as read."
        }
      >
        <MarkAllReadButton upToId={list.unread > 0 ? list.newestId : null} />
      </PageHeader>

      <div className="mt-8 flex flex-col gap-4">
        {list.total === 0 ? (
          <div className="rounded-panel border border-line bg-surface">
            <EmptyState
              icon={BellOff}
              title="No notifications yet"
              action={
                <Button asChild variant="secondary" size="sm">
                  <Link href={staff ? "/queue" : "/requests"}>
                    {staff ? "Open your queue" : "See your requests"}
                  </Link>
                </Button>
              }
            >
              {staff
                ? "You’ll get one here when a student replies on a request assigned to you."
                : "You’ll get one here when staff change a request’s status or reply."}
            </EmptyState>
          </div>
        ) : (
          <>
            <p
              id="notifications-status"
              role="status"
              tabIndex={-1}
              data-testid="notification-status"
              className="self-start rounded-control text-small text-ink-muted outline-none focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:ring-offset-2"
            >
              {list.unread === 0
                ? "You’re all caught up: every notification is read."
                : `${formatNumber(list.unread)} unread of ${formatNumber(list.total)}.`}
            </p>
            <section aria-labelledby="notification-list-title">
              <h2 id="notification-list-title" className="sr-only">
                Your notifications, newest first
              </h2>
              <ul className="overflow-hidden rounded-panel border border-line bg-surface">
                {list.rows.map((n) => (
                  <li
                    key={n.id}
                    id={`notification-${n.id}`}
                    data-unread={!n.isRead || undefined}
                    className={cn(
                      "group relative flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-line px-5 py-4 last:border-b-0 sm:flex-nowrap",
                      n.isRead
                        ? "bg-surface hover:bg-paper/60"
                        : "bg-petrol-50/60 hover:bg-petrol-50",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-2 size-2 shrink-0 rounded-full",
                        n.isRead ? "bg-transparent" : "bg-petrol-700",
                      )}
                    />
                    <div className="min-w-0 flex-1 text-small">
                      <p>
                        <Link
                          id={`notification-link-${n.id}`}
                          href={`/requests/${n.requestNumber}`}
                          prefetch={false}
                          className={cn(
                            "break-words underline-offset-2 outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700 focus-visible:after:ring-inset",
                            n.isRead ? "text-ink-muted" : "font-semibold text-ink",
                          )}
                        >
                          {n.isRead ? null : <span className="sr-only">Unread: </span>}
                          {n.message}
                        </Link>
                      </p>
                      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-caption text-ink-muted">
                        <Code>{n.requestNumber}</Code>
                        <span aria-hidden="true">·</span>
                        <span className="min-w-0 break-words">{n.requestTitle}</span>
                        <span aria-hidden="true">·</span>
                        <time dateTime={n.createdAt.toISOString()} className="whitespace-nowrap">
                          {formatAge(n.createdAt.toISOString(), asOf)}
                        </time>
                      </p>
                    </div>
                    <div className="empty:hidden max-sm:basis-full max-sm:pl-5">
                      <MarkReadButton id={n.id} label={n.message} read={n.isRead} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <Pagination page={list.page} pageCount={list.pageCount} hrefFor={address} />
          </>
        )}
      </div>
    </>
  );
}
