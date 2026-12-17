import { Search } from "lucide-react";

import { STATUS_META } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import type { RequestStatus } from "@/lib/domain/status";

import type { QueueParams, QueueSort, QueueStatus } from "../queue-params";

const SORT_LABELS: Record<QueueSort, string> = {
  oldest: "Waiting longest",
  newest: "Newest first",
  updated: "Recently updated",
};
const STATUS_ORDER: RequestStatus[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"];

/**
 * Search, status, sort and (on the department view) "not assigned yet": a plain GET form the
 * server answers, so every view of the queue has its own address. Status counts are for the
 * current view and search.
 */
export function QueueFilters({
  params,
  counts,
}: {
  params: QueueParams;
  counts: Record<RequestStatus, number>;
}) {
  const open = counts.PENDING + counts.IN_PROGRESS;
  const all = STATUS_ORDER.reduce((n, s) => n + counts[s], 0);
  const label = (status: QueueStatus) =>
    status === "open"
      ? `Open (${open})`
      : status === "all"
        ? `All (${all})`
        : `${STATUS_META[status].label} (${counts[status]})`;

  return (
    <form role="search" action="/queue" method="get" className="flex min-w-0 flex-col gap-4">
      {params.view === "department" ? <input type="hidden" name="view" value="department" /> : null}
      <div className="grid gap-4 md:grid-cols-[auto_auto_1fr] lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] md:items-end">
        <Field className="md:col-span-3 lg:col-span-1">
          <FieldLabel>Search by request, student or service</FieldLabel>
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
              placeholder="REQ-2026-000012, a name or a student code…"
              className="pl-10"
            />
          </div>
        </Field>
        <Field>
          <FieldLabel>Status</FieldLabel>
          <NativeSelect name="status" defaultValue={params.status} className="md:w-48">
            {(["open", ...STATUS_ORDER, "all"] as QueueStatus[]).map((status) => (
              <option key={status} value={status}>
                {label(status)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel>Sort</FieldLabel>
          <NativeSelect name="sort" defaultValue={params.sort} className="md:w-48">
            {(Object.keys(SORT_LABELS) as QueueSort[]).map((sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button type="submit" variant="secondary" className="md:justify-self-start">
          Show requests
        </Button>
      </div>
      {params.view === "department" ? (
        <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-3 text-small font-semibold text-ink">
          <input
            type="checkbox"
            name="unassigned"
            value="1"
            defaultChecked={params.unassignedOnly}
            className="size-5 accent-petrol-700"
          />
          Only requests nobody is assigned to yet
        </label>
      ) : null}
    </form>
  );
}
