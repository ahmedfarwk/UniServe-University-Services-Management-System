import { Search } from "lucide-react";

import { STATUS_META } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import type { RequestStatus } from "@/lib/domain/status";
import { cn } from "@/lib/utils";

import {
  requestListAddress,
  STATUSES,
  type RequestListParams,
  type RequestSort,
} from "../my-requests-params";

const SORT_LABELS: Record<RequestSort, string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  updated: "Recently updated",
};

/**
 * Search, status and sort for My Requests: a plain GET form the server answers, so every view
 * has its own address. Show requests applies the search and the sort together.
 */
export function RequestFilters({
  params,
  counts,
}: {
  params: RequestListParams;
  counts: Record<RequestStatus, number>;
}) {
  const all = STATUSES.reduce((n, s) => n + counts[s], 0);

  return (
    <form role="search" action="/requests" method="get" className="flex min-w-0 flex-col gap-4">
      {params.status ? <input type="hidden" name="status" value={params.status} /> : null}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
        <Field>
          <FieldLabel>Search by request number, title or service</FieldLabel>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-[1.125rem] -translate-y-1/2 text-ink-muted"
            />
            <Input
              type="search"
              name="q"
              defaultValue={params.query}
              maxLength={100}
              autoComplete="off"
              spellCheck={false}
              placeholder="REQ-2026-000012 or Wi-Fi"
              className="pl-10"
            />
          </div>
        </Field>
        <Field>
          <FieldLabel>Sort</FieldLabel>
          <NativeSelect name="sort" defaultValue={params.sort} className="sm:w-52">
            {(Object.keys(SORT_LABELS) as RequestSort[]).map((sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {/* One button applies both: changing the sort never reloads the page by itself. */}
        <Button type="submit" variant="secondary">
          Show requests
        </Button>
      </div>

      <nav aria-label="Filter by status" className="min-w-0">
        <ul className="relative flex flex-wrap gap-2 max-sm:-mx-5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-5 max-sm:pb-1">
          <li className="shrink-0">
            <StatusChip
              href={requestListAddress({ ...params, status: null, page: 1 })}
              current={params.status === null}
              label="All"
              count={all}
            />
          </li>
          {STATUSES.map((status) => {
            const { label, icon: Icon, text } = STATUS_META[status];
            return (
              <li key={status} className="shrink-0">
                <StatusChip
                  href={requestListAddress({ ...params, status, page: 1 })}
                  current={params.status === status}
                  label={label}
                  count={counts[status]}
                  icon={
                    <Icon
                      aria-hidden="true"
                      className={cn("size-4", params.status !== status && text)}
                    />
                  }
                />
              </li>
            );
          })}
        </ul>
      </nav>
    </form>
  );
}

function StatusChip({
  href,
  current,
  label,
  count,
  icon,
}: {
  href: string;
  current: boolean;
  label: string;
  count: number;
  icon?: React.ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={current ? "true" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-small font-semibold transition-[border-color,background-color,color] duration-150",
        current
          ? "border-petrol-700 bg-petrol-700 text-white"
          : count === 0
            ? "border-line bg-surface text-ink-muted hover:border-petrol-700"
            : "border-control-line bg-surface text-ink hover:border-petrol-700 hover:bg-petrol-50",
      )}
    >
      {icon}
      {label}
      <span
        className={cn(
          "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-micro font-bold tabular-nums",
          current ? "bg-white text-petrol-900" : "bg-paper text-ink",
        )}
      >
        <span aria-hidden="true">{count}</span>
        <span className="sr-only">{`, ${count} ${count === 1 ? "request" : "requests"}`}</span>
      </span>
    </a>
  );
}
