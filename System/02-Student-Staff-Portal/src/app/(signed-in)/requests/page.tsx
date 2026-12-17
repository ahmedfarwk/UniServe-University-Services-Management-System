import type { Metadata } from "next";
import Link from "next/link";
import { Inbox, Plus, SearchX } from "lucide-react";

import { ForgetParams } from "@/components/app/forget-params";
import { FocusOnArrival } from "@/components/app/focus-on-arrival";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Code } from "@/components/app/request-number";
import { RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { listMyRequests, PAGE_SIZE } from "@/features/requests/my-requests";
import {
  parseRequestListParams,
  requestListAddress,
  type RequestListParams,
} from "@/features/requests/my-requests-params";
import { RequestFilters } from "@/features/requests/components/request-filters";
import { RequestTable } from "@/features/requests/components/request-table";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export const metadata: Metadata = { title: "My requests" };

const REQUEST_NUMBER = /^REQ-\d{4}-\d{6}$/;

export default async function MyRequestsPage({ searchParams }: PageProps<"/requests">) {
  const raw = await searchParams;
  const params = parseRequestListParams(raw);
  const user = await requireCapability("viewOwnRequests", { returnTo: requestListAddress(params) });
  const sent = typeof raw.sent === "string" && REQUEST_NUMBER.test(raw.sent) ? raw.sent : null;

  return (
    <RoleShell user={user} current="/requests">
      <PageHeader
        title="My requests"
        description="Every request you’ve sent, where it is now, and when it moved."
      >
        <Button asChild>
          <Link href="/services">
            <Plus aria-hidden="true" />
            New request
          </Link>
        </Button>
      </PageHeader>
      <Requests studentId={user.id} params={params} sent={sent} again={raw.again === "1"} />
    </RoleShell>
  );
}

async function Requests({
  studentId,
  params,
  sent,
  again,
}: {
  studentId: string;
  params: RequestListParams;
  sent: string | null;
  again: boolean;
}) {
  const [list, confirmed] = await Promise.all([
    listMyRequests(db, studentId, params),
    // The confirmation names a request only if it is this student's own.
    sent
      ? db.serviceRequest.findFirst({
          where: { requestNumber: sent, studentId },
          select: {
            requestNumber: true,
            title: true,
            service: {
              select: { category: { select: { department: { select: { name: true } } } } },
            },
          },
        })
      : null,
  ]);
  const filtered = params.query !== "" || params.status !== null;
  const first = (list.page - 1) * PAGE_SIZE + 1;
  const last = first + list.rows.length - 1;

  return (
    <div className="mt-8 flex flex-col gap-6">
      {confirmed ? (
        <FocusOnArrival label={again ? "You already sent this request" : "Request sent"}>
          <ForgetParams names={["sent", "again"]} />
          <Notice
            tone={again ? "info" : "success"}
            title={again ? "You already sent this request" : "Request sent"}
          >
            <p>
              {again ? "It wasn’t sent twice. " : null}
              Your request number is <Code className="text-ink">{confirmed.requestNumber}</Code>. It
              went to {confirmed.service.category.department.name}, and you’ll get a notification
              when its status changes.
            </p>
          </Notice>
        </FocusOnArrival>
      ) : null}

      {list.everything === 0 ? (
        <div className="rounded-panel border border-line bg-surface">
          <EmptyState
            icon={Inbox}
            title="You haven’t sent a request yet"
            action={
              <Button asChild variant="secondary" size="sm">
                <Link href="/services">Browse services</Link>
              </Button>
            }
          >
            Choose a service, describe what you need, and follow it here.
          </EmptyState>
        </div>
      ) : (
        <>
          <RequestFilters params={params} counts={list.counts} />
          <section aria-labelledby="results" className="flex flex-col gap-4">
            <h2 id="results" className="sr-only">
              Results
            </h2>
            {list.total > 0 ? (
              <p className="text-small text-ink-muted" data-testid="result-count">
                {`Showing ${first}–${last} of ${list.total} ${list.total === 1 ? "request" : "requests"}.`}
              </p>
            ) : null}
            {list.total === 0 ? (
              <div className="rounded-panel border border-line bg-surface">
                <EmptyState
                  icon={SearchX}
                  title="No requests match"
                  action={
                    <Button asChild variant="secondary" size="sm">
                      <Link href="/requests">Show all requests</Link>
                    </Button>
                  }
                >
                  {filtered ? "Try another word or status, or show all your requests." : null}
                </EmptyState>
              </div>
            ) : (
              <div className="overflow-hidden rounded-panel border border-line bg-surface">
                <RequestTable rows={list.rows} highlight={confirmed?.requestNumber} />
              </div>
            )}
            <Pagination
              page={list.page}
              pageCount={list.pageCount}
              hrefFor={(page) => requestListAddress({ ...params, page })}
            />
          </section>
        </>
      )}
    </div>
  );
}
