import { Search } from "lucide-react";

import { STATUS_META } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import type { QueueSort, QueueStatus } from "@/features/queue/queue-params";
import type { RequestStatus } from "@/lib/domain/status";

import type { AdminRequestParams, Assignment } from "../requests-params";

const SORT_LABELS: Record<QueueSort, string> = {
  oldest: "Waiting longest",
  newest: "Newest first",
  updated: "Recently updated",
};
const ASSIGNMENT_LABELS: Record<Assignment, string> = {
  any: "Anyone or nobody",
  unassigned: "Not assigned yet",
  assigned: "Assigned to someone",
};
const STATUS_ORDER: RequestStatus[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"];

/**
 * Search and filters for All requests: a plain GET form the server answers, so every view has
 * its own address (and the dashboard can link straight to one). Status counts follow the other
 * filters and the search.
 */
export function AdminRequestFilters({
  params,
  counts,
  departments,
  categories,
}: {
  params: AdminRequestParams;
  counts: Record<RequestStatus, number>;
  departments: { id: number; name: string }[];
  categories: { id: number; name: string; departmentId: number }[];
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
    <form
      role="search"
      action="/admin/requests"
      method="get"
      className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]"
    >
      <Field className="md:col-span-2 xl:col-span-1">
        <FieldLabel>Search</FieldLabel>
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
            spellCheck={false}
            autoComplete="off"
            placeholder="Number, title, student or staff…"
            className="pl-10"
          />
        </div>
      </Field>
      <Field>
        <FieldLabel>Status</FieldLabel>
        <NativeSelect name="status" defaultValue={params.status}>
          {(["open", ...STATUS_ORDER, "all"] as QueueStatus[]).map((status) => (
            <option key={status} value={status}>
              {label(status)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel>Department</FieldLabel>
        <NativeSelect name="department" defaultValue={params.departmentId ?? ""}>
          <option value="">Every department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel>Service category</FieldLabel>
        <NativeSelect name="category" defaultValue={params.categoryId ?? ""}>
          <option value="">Every category</option>
          {/* Grouped by Department, so a category is easy to match with its department. */}
          {departments.map((d) => {
            const own = categories.filter((c) => c.departmentId === d.id);
            return own.length > 0 ? (
              <optgroup key={d.id} label={d.name}>
                {own.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel>Assigned to</FieldLabel>
        <NativeSelect name="assigned" defaultValue={params.assignment}>
          {(Object.keys(ASSIGNMENT_LABELS) as Assignment[]).map((a) => (
            <option key={a} value={a}>
              {ASSIGNMENT_LABELS[a]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel>Sort</FieldLabel>
        <NativeSelect name="sort" defaultValue={params.sort}>
          {(Object.keys(SORT_LABELS) as QueueSort[]).map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {/* Kept while the list shows the dashboard's "closed in the last 30 days". */}
      {params.closedRecently ? <input type="hidden" name="closed" value="30d" /> : null}
      {/* Kept while the list shows one service, from that service's page. */}
      {params.serviceId ? <input type="hidden" name="service" value={params.serviceId} /> : null}
      <div className="flex items-end md:col-span-2 xl:col-span-2">
        <Button type="submit" variant="secondary" className="w-full sm:w-auto">
          Show requests
        </Button>
      </div>
    </form>
  );
}
