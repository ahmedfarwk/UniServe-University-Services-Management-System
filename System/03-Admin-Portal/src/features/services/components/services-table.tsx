import Link from "next/link";

import { cn } from "@/lib/utils";

import type { ServiceRow } from "../admin-services";
import { LocationBadge, ServiceStatusBadge } from "./service-badges";

const HEADINGS = ["Service", "Category", "Requests", "Status"];

const requests = (n: number) => (n === 1 ? "1 request" : `${n} requests`);

/**
 * Services as one semantic table; on phones and tablets each row becomes a card (the headings
 * move to screen-reader text). The name opens the service, and its link covers the row.
 */
export function ServicesTable({ rows }: { rows: ServiceRow[] }) {
  const cell =
    "block lg:table-cell lg:border-b lg:border-line lg:px-4 lg:py-3.5 lg:align-middle lg:first:pl-5 lg:last:pr-5";
  return (
    <table
      className="relative block w-full border-collapse text-small lg:table"
      aria-label="Services"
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
        {rows.map((r) => (
          <tr
            role="row"
            key={r.id}
            data-service={r.name}
            className="relative flex flex-col gap-2 border-b border-line px-5 py-4 hover:bg-paper/60 lg:table-row lg:p-0 [&:last-child]:border-b-0 lg:[&:last-child>td]:border-b-0"
          >
            <td role="cell" className={cn(cell, "min-w-0 lg:max-w-[26rem]")}>
              <Link
                href={`/admin/services/${r.id}`}
                className="block font-bold break-words text-ink outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700 focus-visible:after:ring-inset"
              >
                {r.name}
              </Link>
              <span className="mt-0.5 line-clamp-2 block break-words text-ink-muted">
                {r.description}
              </span>
            </td>
            <td role="cell" className={cell}>
              <span className="font-semibold text-ink">{r.categoryName}</span>
              <span className="text-ink-muted lg:block">
                <span aria-hidden="true" className="lg:hidden">
                  {" · "}
                </span>
                {r.departmentName}
              </span>
            </td>
            <td role="cell" className={cn(cell, "text-ink tabular-nums lg:whitespace-nowrap")}>
              {r.totalRequests === 0 ? (
                <span className="text-ink-muted">No requests yet</span>
              ) : (
                <>
                  <span className="font-semibold">{`${r.openRequests} open`}</span>
                  <span className="text-ink-muted lg:block">
                    <span aria-hidden="true" className="lg:hidden">
                      {" · "}
                    </span>
                    {`${requests(r.totalRequests)} in all`}
                  </span>
                </>
              )}
            </td>
            <td role="cell" className={cell}>
              <span className="flex flex-wrap gap-2">
                <ServiceStatusBadge isActive={r.isActive} />
                {r.requiresLocation ? <LocationBadge /> : null}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
