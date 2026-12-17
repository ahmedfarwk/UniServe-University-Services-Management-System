import Link from "next/link";

import { Code } from "@/components/app/request-number";
import { DepartmentSign, departmentKind } from "@/components/app/department-sign";
import { RouteTrack } from "@/components/app/route-track";
import { STATUS_META } from "@/components/app/status";
import { StatusBadge } from "@/components/app/status-badge";
import { formatShortDate } from "@/lib/format";

import type { DashboardRequest } from "../student-dashboard";

/** The five newest requests, each with its route so far, each opening its own page. */
export function RecentRequests({ requests }: { requests: DashboardRequest[] }) {
  if (requests.length === 0) return null;
  return (
    <section aria-labelledby="recent-title">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="recent-title" className="text-section font-bold text-ink">
          Recent requests
        </h2>
        <Link
          href="/requests"
          className="inline-flex min-h-11 items-center text-small font-semibold text-petrol-700 underline-offset-2 hover:underline"
        >
          See all<span className="sr-only"> your requests</span>
        </Link>
      </div>
      <ul className="flex flex-col gap-3">
        {requests.map((r) => {
          const dates = Object.fromEntries(
            Object.entries(r.dates).map(([status, iso]) => [status, formatShortDate(iso)]),
          );
          return (
            <li
              key={r.requestNumber}
              data-request={r.requestNumber}
              className="relative rounded-panel border border-line bg-surface p-5 transition-colors duration-150 hover:border-petrol-700"
            >
              <div className="flex flex-wrap items-start gap-x-4 gap-y-3 sm:flex-nowrap">
                <DepartmentSign kind={departmentKind(r.departmentName)} className="max-sm:hidden" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-muted">
                    <Code>{r.requestNumber}</Code>
                    <span>{r.serviceName}</span>
                  </div>
                  <h3 className="mt-1 font-bold break-words text-ink">
                    <Link
                      href={`/requests/${r.requestNumber}`}
                      // Never prefetched: opening a request marks its notifications read.
                      prefetch={false}
                      className="outline-none after:absolute after:inset-0 after:rounded-panel after:content-[''] hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700"
                    >
                      {r.title}
                    </Link>
                  </h3>
                  <p className="mt-0.5 text-caption text-ink-muted">
                    {r.departmentName} ·{" "}
                    <span className="whitespace-nowrap">
                      sent {formatShortDate(r.createdAt.toISOString())}
                    </span>
                  </p>
                  <p className="sr-only">
                    {`${STATUS_META[r.status].label} since ${dates[r.status] ?? ""}.`}
                  </p>
                </div>
                <div className="shrink-0 max-sm:order-first max-sm:basis-full">
                  <StatusBadge status={r.status} />
                </div>
              </div>
              <RouteTrack path={r.path} dates={dates} className="mt-5" aria-hidden />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
