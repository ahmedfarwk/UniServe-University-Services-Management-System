import Link from "next/link";
import { UserRound } from "lucide-react";

import { Code } from "@/components/app/request-number";
import { RouteTrack } from "@/components/app/route-track";
import { STATUS_META } from "@/components/app/status";
import { StatusBadge } from "@/components/app/status-badge";
import { formatAge, formatDate, formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { QueueRow } from "../queue";

/**
 * A row of a work list: the staff queue's (with "You" for the viewer's own requests and a
 * location) or an admin's All requests (with the Department instead).
 */
export type WorkRow = Omit<QueueRow, "location" | "assignedToMe"> & {
  location?: string | null;
  assignedToMe?: boolean;
  departmentName?: string;
};

const HEADINGS = ["Request", "Student", "Status", "Assigned to", "Sent"];

/**
 * A work list (the queue, or All requests) as one semantic table; on phones and tablets each row becomes a card (headings
 * move to screen-reader text). Each row's title opens the request; the link covers the row.
 * Who has a request is always written out, so "not assigned" never rests on colour.
 */
export function QueueTable({
  rows,
  asOf,
  label,
}: {
  rows: WorkRow[];
  asOf: string;
  label: string;
}) {
  const cell =
    "block lg:table-cell lg:border-b lg:border-line lg:px-4 lg:py-3.5 lg:align-middle lg:first:pl-5 lg:last:pr-5";
  return (
    <table
      className="relative block w-full border-collapse text-small lg:table"
      aria-label={label}
      role="table"
    >
      <thead role="rowgroup" className="max-lg:sr-only">
        <tr role="row">
          {HEADINGS.map((h) => (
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
          const dates = Object.fromEntries(
            Object.entries(r.dates).map(([status, iso]) => [status, formatShortDate(iso)]),
          );
          const created = r.createdAt.toISOString();
          return (
            <tr
              role="row"
              key={r.requestNumber}
              data-request={r.requestNumber}
              className="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-b border-line px-5 py-4 hover:bg-paper/60 lg:table-row lg:p-0 [&:last-child]:border-b-0 lg:[&:last-child>td]:border-b-0"
            >
              <td
                role="cell"
                className={cn(cell, "col-start-1 row-start-2 min-w-0 lg:max-w-[22rem]")}
              >
                <Code className="text-caption text-ink-muted">{r.requestNumber}</Code>
                <Link
                  href={`/requests/${r.requestNumber}`}
                  // Never prefetched: opening a request marks its notifications read.
                  prefetch={false}
                  className="mt-0.5 block font-bold break-words text-ink outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700 focus-visible:after:ring-inset"
                >
                  {r.title}
                </Link>
                <span className="block text-caption break-words text-ink-muted">
                  {r.serviceName}
                  {r.departmentName ? ` · ${r.departmentName}` : null}
                  {r.location ? ` · ${r.location}` : null}
                </span>
              </td>
              <td role="cell" className={cn(cell, "col-start-1 row-start-3 min-w-0")}>
                <span className="font-semibold break-words text-ink lg:block">
                  {r.student.fullName}
                </span>
                {r.student.studentCode ? (
                  <>
                    <span aria-hidden="true" className="text-ink-muted lg:hidden">
                      {" · "}
                    </span>
                    <Code className="text-caption text-ink-muted lg:block">
                      {r.student.studentCode}
                    </Code>
                  </>
                ) : null}
              </td>
              <td role="cell" className={cn(cell, "col-start-1 row-start-1")}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:flex-col lg:items-start">
                  <StatusBadge status={r.status} />
                  <span className="max-lg:hidden">
                    <RouteTrack path={r.path} dates={dates} size="compact" />
                  </span>
                  {dates[r.status] ? (
                    <span className="sr-only">{`${STATUS_META[r.status].label} since ${dates[r.status]}`}</span>
                  ) : null}
                </div>
              </td>
              <td role="cell" className={cn(cell, "col-start-1 row-start-4 whitespace-nowrap")}>
                <span aria-hidden="true" className="text-ink-muted lg:hidden">
                  Assigned to{" "}
                </span>
                <Assignee row={r} />
              </td>
              <td
                role="cell"
                className={cn(
                  cell,
                  "col-start-2 row-span-4 row-start-1 self-start text-right whitespace-nowrap text-ink-muted lg:text-left lg:text-ink",
                )}
              >
                <span className="sr-only lg:hidden">Sent </span>
                <time dateTime={created}>
                  <span aria-hidden="true">{formatAge(created, asOf)}</span>
                  {/* The exact date for every reader, not only on hover. */}
                  <span className="sr-only">{formatDate(created)}</span>
                </time>
                {(r.status === "COMPLETED" || r.status === "REJECTED") && dates[r.status] ? (
                  <span className="block text-caption text-ink-muted">
                    Closed {dates[r.status]}
                  </span>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Assignee({ row }: { row: WorkRow }) {
  if (row.assignedToMe) {
    return (
      <span className="inline-flex items-center gap-1.5 font-semibold text-petrol-700">
        <UserRound aria-hidden="true" className="size-4" />
        You
      </span>
    );
  }
  if (row.assignee) return <span className="text-ink">{row.assignee.fullName}</span>;
  return (
    <span className="inline-flex items-center rounded-control border border-dashed border-control-line px-2 py-0.5 text-caption font-semibold text-ink">
      Not assigned yet
    </span>
  );
}
