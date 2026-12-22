import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";

import {
  SERVICE_SORTS,
  SERVICE_STATUSES,
  type ServiceSort,
  type ServiceStatusFilter,
  type ServicesParams,
} from "../services-params";

const STATUS_LABELS: Record<ServiceStatusFilter, string> = {
  all: "Any status",
  active: "Active",
  inactive: "Deactivated",
};
const SORT_LABELS: Record<ServiceSort, string> = {
  name: "Name, A to Z",
  requests: "Most requested",
  newest: "Newest first",
  updated: "Recently changed",
};

/**
 * Search and filters for Services: a plain GET form, so every view has its own address. The
 * status counts follow the search and the other filters.
 */
export function ServicesFilters({
  params,
  counts,
  categories,
  departments,
}: {
  params: ServicesParams;
  counts: Record<ServiceStatusFilter, number>;
  categories: { id: number; name: string; departmentName: string }[];
  departments: { id: number; name: string }[];
}) {
  return (
    <form
      role="search"
      action="/admin/services"
      method="get"
      className="grid min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-4"
    >
      <Field className="md:col-span-2">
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
            autoComplete="off"
            placeholder="Name, description, category…"
            className="pl-10"
          />
        </div>
      </Field>
      <Field>
        <FieldLabel>Status</FieldLabel>
        <NativeSelect name="status" defaultValue={params.status}>
          {SERVICE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {`${STATUS_LABELS[status]} (${counts[status]})`}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel>Department</FieldLabel>
        <NativeSelect name="department" defaultValue={params.departmentId ?? ""}>
          <option value="">Any department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel>Category</FieldLabel>
        <NativeSelect name="category" defaultValue={params.categoryId ?? ""}>
          <option value="">Any category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel>Sort</FieldLabel>
        <NativeSelect name="sort" defaultValue={params.sort}>
          {SERVICE_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="flex items-end md:col-span-2">
        <Button type="submit" variant="secondary" className="w-full sm:w-auto">
          Show services
        </Button>
      </div>
    </form>
  );
}
