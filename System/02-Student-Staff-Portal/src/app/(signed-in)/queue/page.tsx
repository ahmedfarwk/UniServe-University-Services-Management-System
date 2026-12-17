import type { Metadata } from "next";
import Link from "next/link";
import { Inbox, SearchX } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { PasswordChangedToast } from "@/components/app/password-changed-toast";
import { getDepartmentName, RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import { QueueFilters } from "@/features/queue/components/queue-filters";
import { QueueTable } from "@/features/queue/components/queue-table";
import { QueueViews } from "@/features/queue/components/queue-views";
import { listQueue, QUEUE_PAGE_SIZE } from "@/features/queue/queue";
import { parseQueueParams, queueAddress, type QueueParams } from "@/features/queue/queue-params";
import type { Actor } from "@/lib/authz/request-rules";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export const metadata: Metadata = { title: "Queue" };

export default async function StaffQueue({ searchParams }: PageProps<"/queue">) {
  const raw = await searchParams;
  const params = parseQueueParams(raw);
  const user = await requireCapability("viewDepartmentQueue", { returnTo: queueAddress(params) });
  const department = await getDepartmentName(user.departmentId);

  return (
    <RoleShell user={user} current="/queue">
      <PageHeader
        title={department ? `${department} queue` : "Queue"}
        description="Requests sent to your department. Open one to read it, reply, and move it on."
      />
      <Queue actor={user} params={params} department={department} />
      {raw.passwordChanged === "1" ? <PasswordChangedToast /> : null}
    </RoleShell>
  );
}

async function Queue({
  actor,
  params,
  department,
}: {
  actor: Actor;
  params: QueueParams;
  department: string | null;
}) {
  const queue = await listQueue(db, actor, params);
  const asOf = new Date().toISOString();
  const mine = params.view === "mine";
  const filtered =
    params.query !== "" || params.status !== "open" || (!mine && params.unassignedOnly);
  const first = (queue.page - 1) * QUEUE_PAGE_SIZE + 1;
  const last = first + queue.rows.length - 1;
  const departmentName = department ?? "your department";

  return (
    <div className="mt-6 flex flex-col gap-6">
      <QueueViews params={params} counts={queue.tabs} />
      <p className="text-small text-ink-muted" data-testid="queue-summary">
        {queue.tabs.department === 0
          ? "Nothing is open in your department."
          : `${queue.tabs.department} open ${queue.tabs.department === 1 ? "request" : "requests"} in ${departmentName}, ${queue.tabs.mine} assigned to you. `}
        {queue.tabs.unassigned > 0
          ? `${queue.tabs.unassigned} ${queue.tabs.unassigned === 1 ? "isn’t" : "aren’t"} assigned to anyone yet; an administrator assigns ${queue.tabs.unassigned === 1 ? "it" : "them"}.`
          : null}
      </p>
      <QueueFilters params={params} counts={queue.counts} />

      <section aria-labelledby="results" className="flex flex-col gap-4">
        <h2 id="results" className="sr-only">
          {mine ? "Requests assigned to you" : `Requests in ${departmentName}`}
        </h2>
        {queue.total > 0 ? (
          <p className="text-small text-ink-muted" data-testid="result-count">
            {`Showing ${first}–${last} of ${queue.total} ${queue.total === 1 ? "request" : "requests"}.`}
          </p>
        ) : null}
        {queue.total === 0 ? (
          <div className="rounded-panel border border-line bg-surface">
            {filtered ? (
              <EmptyState
                icon={SearchX}
                title="No requests match"
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link href={queueAddress({ view: params.view })}>Clear the filters</Link>
                  </Button>
                }
              >
                Try another word or status, or clear the filters.
              </EmptyState>
            ) : (
              <EmptyState
                icon={Inbox}
                title={
                  mine ? "Nothing open is assigned to you" : "Your department’s queue is empty"
                }
                action={
                  mine && queue.tabs.department > 0 ? (
                    <Button asChild variant="secondary" size="sm">
                      <Link href={queueAddress({ view: "department" })}>See your department</Link>
                    </Button>
                  ) : undefined
                }
              >
                {mine
                  ? "When an administrator assigns you a request, it appears here."
                  : `New requests for ${departmentName} appear here as soon as students send them.`}
              </EmptyState>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-panel border border-line bg-surface">
            <QueueTable
              rows={queue.rows}
              asOf={asOf}
              label={mine ? "Requests assigned to you" : `Requests in ${departmentName}`}
            />
          </div>
        )}
        <Pagination
          page={queue.page}
          pageCount={queue.pageCount}
          hrefFor={(page) => queueAddress({ ...params, page })}
        />
      </section>
    </div>
  );
}
