import Link from "next/link";

import { Code } from "@/components/app/request-number";
import { RouteTrack } from "@/components/app/route-track";
import { STATUS_META } from "@/components/app/status";
import { StatusBadge } from "@/components/app/status-badge";
import { formatDate, formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { MyRequestRow } from "../my-requests";

/**
 * The student's requests as one semantic table. On phones each row becomes a card (the
 * column headings move to screen-reader text), so there is one list for every size. The
 * roles are explicit because a table restyled as blocks loses them in some screen readers.
 * Each row's title opens the request's page; the link covers the whole row.
 */
export function RequestTable({ rows, highlight }: { rows: MyRequestRow[]; highlight?: string }) {
  const cell =
    "block lg:table-cell lg:border-b lg:border-line lg:px-4 lg:py-3.5 lg:align-middle lg:first:pl-5 lg:last:pr-5";
  return (
    <table
      className="relative block w-full border-collapse text-small lg:table"
      aria-label="Your requests"
      role="table"
    >
      <thead role="rowgroup" className="max-lg:sr-only">
        <tr role="row">
          {["Request", "Service", "Sent", "Status", "Progress"].map((h) => (
            <th
              key={h}
              scope="col"
              role="columnheader"
              className="h-10 border-b border-line bg-paper/60 px-4 text-left text-caption font-semibold whitespace-nowrap text-ink-muted first:pl-5 last:pr-5"
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block lg:table-row-group">
        {rows.map((r) => {
          const isNew = r.requestNumber === highlight;
          const dates = Object.fromEntries(
            Object.entries(r.dates).map(([status, iso]) => [status, formatShortDate(iso)]),
          );
          return (
            <tr
              role="row"
              key={r.requestNumber}
              data-request={r.requestNumber}
              data-new={isNew || undefined}
              className={cn(
                "relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-b border-line px-5 py-4 hover:bg-paper/60 lg:table-row lg:p-0 [&:last-child]:border-b-0 lg:[&:last-child>td]:border-b-0",
                isNew && "bg-petrol-50/70",
              )}
            >
              <td
                role="cell"
                className={cn(cell, "col-start-1 row-start-2 min-w-0 lg:max-w-[22rem]")}
              >
                <Code className="text-caption text-ink-muted">{r.requestNumber}</Code>
                {isNew ? (
                  <span className="ml-2 rounded-control bg-petrol-700 px-1.5 py-0.5 text-micro font-bold text-white">
                    New
                  </span>
                ) : null}
                <Link
                  href={`/requests/${r.requestNumber}`}
                  // Never prefetched: opening a request marks its notifications read.
                  prefetch={false}
                  className="mt-0.5 block font-bold break-words text-ink outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700 focus-visible:after:ring-inset"
                >
                  {r.title}
                </Link>
                {r.location ? (
                  <span className="block text-caption break-words text-ink-muted">
                    {r.location}
                  </span>
                ) : null}
              </td>
              <td
                role="cell"
                className={cn(cell, "col-start-1 row-start-3 text-ink-muted lg:text-ink")}
              >
                <span className="lg:block">{r.serviceName}</span>
                <span aria-hidden="true" className="lg:hidden">
                  {" · "}
                </span>
                <span className="text-ink-muted lg:block lg:text-caption">{r.departmentName}</span>
              </td>
              <td
                role="cell"
                className={cn(
                  cell,
                  "col-start-1 row-start-4 whitespace-nowrap text-ink-muted lg:text-ink",
                )}
              >
                <span aria-hidden="true" className="lg:hidden">
                  Sent{" "}
                </span>
                <time dateTime={r.createdAt.toISOString()}>
                  {formatDate(r.createdAt.toISOString())}
                </time>
              </td>
              <td role="cell" className={cn(cell, "col-start-1 row-start-1")}>
                <StatusBadge status={r.status} />
              </td>
              <td
                role="cell"
                className={cn(cell, "col-start-2 row-span-4 row-start-1 self-center")}
              >
                <RouteTrack path={r.path} dates={dates} size="compact" />
                {/* The track is drawn for the eye; this says the same in words. */}
                {dates[r.status] ? (
                  <span className="sr-only">{`${STATUS_META[r.status].label} since ${dates[r.status]}`}</span>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
