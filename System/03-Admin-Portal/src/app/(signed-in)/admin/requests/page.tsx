import type { Metadata } from "next";
import Link from "next/link";
import { Inbox, SearchX } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import { ALL_REQUESTS_PAGE_SIZE, listAllRequests } from "@/features/admin/all-requests";
import { AdminRequestFilters } from "@/features/admin/components/request-filters";
import {
  adminRequestsAddress,
  parseAdminRequestParams,
  type AdminRequestParams,
} from "@/features/admin/requests-params";
import { QueueTable } from "@/features/queue/components/queue-table";
import type { Actor } from "@/lib/authz/request-rules";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export const metadata: Metadata = { title: "All requests" };

export default async function AllRequestsPage({ searchParams }: PageProps<"/admin/requests">) {
  const params = parseAdminRequestParams(await searchParams);
  const user = await requireCapability("viewAllRequests", {
    returnTo: adminRequestsAddress(params),
  });
  return (
    <RoleShell user={user} current="/admin/requests">
      <PageHeader
        title="All requests"
        description="Every department’s requests. Open one to assign it, change its status or reply."
      />
      <AllRequests actor={user} params={params} />
    </RoleShell>
  );
}

async function AllRequests({ actor, params }: { actor: Actor; params: AdminRequestParams }) {
  const list = await listAllRequests(db, actor, params);
  const asOf = new Date().toISOString();
  const filtered =
    params.query !== "" ||
    params.status !== "open" ||
    params.departmentId !== null ||
    params.categoryId !== null ||
    params.serviceId !== null ||
    params.assignment !== "any" ||
    params.closedRecently;
  const first = (list.page - 1) * ALL_REQUESTS_PAGE_SIZE + 1;
  const last = first + list.rows.length - 1;

  return (
    <div className="mt-6 flex flex-col gap-6">
      <AdminRequestFilters
        params={params}
        counts={list.counts}
        departments={list.departments}
        categories={list.categories}
      />
      <section aria-labelledby="results" className="flex flex-col gap-4">
        <h2 id="results" className="sr-only">
          Requests
        </h2>
        {list.service ? (
          <p className="text-small text-ink">
            {`Only requests for ${list.service.name}. `}
            <Link
              href={adminRequestsAddress({ ...params, serviceId: null, page: 1 })}
              className="rounded-control font-semibold text-petrol-700 underline underline-offset-2 focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:outline-none"
            >
              Show every service
            </Link>
          </p>
        ) : null}
        {params.closedRecently ? (
          <p className="text-small text-ink">
            Only requests completed or rejected in the last 30 days.{" "}
            <Link
              href={adminRequestsAddress({ ...params, closedRecently: false, page: 1 })}
              className="rounded-control font-semibold text-petrol-700 underline underline-offset-2 focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:outline-none"
            >
              Show them from any time
            </Link>
          </p>
        ) : null}
        {list.total > 0 ? (
          <p className="text-small text-ink-muted" data-testid="result-count">
            {`Showing ${first}–${last} of ${list.total} ${list.total === 1 ? "request" : "requests"}.`}
          </p>
        ) : null}
        {list.total === 0 ? (
          <div className="rounded-panel border border-line bg-surface">
            {filtered ? (
              <EmptyState
                icon={SearchX}
                title="No requests match"
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link href="/admin/requests">Clear the filters</Link>
                  </Button>
                }
              >
                Try another word, status or department, or clear the filters.
              </EmptyState>
            ) : (
              <EmptyState icon={Inbox} title="Nothing is open">
                Every request has been completed or rejected. New ones appear here as soon as
                students send them.
              </EmptyState>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-panel border border-line bg-surface">
            <QueueTable rows={list.rows} asOf={asOf} label="Requests" />
          </div>
        )}
        <Pagination
          page={list.page}
          pageCount={list.pageCount}
          hrefFor={(page) => adminRequestsAddress({ ...params, page })}
        />
      </section>
    </div>
  );
}
