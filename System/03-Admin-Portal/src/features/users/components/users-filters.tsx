import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import type { Role } from "@/lib/authz/capabilities";

import {
  ROLE_FILTERS,
  type RoleFilter,
  type StatusFilter,
  type UserSort,
  type UsersParams,
} from "../users-params";

const ROLE_LABELS: Record<RoleFilter, string> = {
  all: "Every role",
  STUDENT: "Students",
  STAFF: "Staff members",
  ADMIN: "Admins",
};
const STATUS_LABELS: Record<StatusFilter, string> = {
  all: "Any status",
  active: "Active",
  inactive: "Deactivated",
  temporary: "Temporary password",
};
const SORT_LABELS: Record<UserSort, string> = {
  name: "Name, A to Z",
  newest: "Newest first",
  oldest: "Oldest first",
};

/**
 * Search and filters for Users: a plain GET form, so every view has its own address. Role
 * counts follow the search and the other filters.
 */
export function UsersFilters({
  params,
  counts,
  departments,
}: {
  params: UsersParams;
  counts: Record<Role, number>;
  departments: { id: number; name: string }[];
}) {
  const all = counts.STUDENT + counts.STAFF + counts.ADMIN;
  return (
    <form
      role="search"
      action="/admin/users"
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
            spellCheck={false}
            autoComplete="off"
            placeholder="Name, username, student code…"
            className="pl-10"
          />
        </div>
      </Field>
      <Field>
        <FieldLabel>Role</FieldLabel>
        <NativeSelect name="role" defaultValue={params.role}>
          {ROLE_FILTERS.map((role) => (
            <option key={role} value={role}>
              {`${ROLE_LABELS[role]} (${role === "all" ? all : counts[role]})`}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel>Status</FieldLabel>
        <NativeSelect name="status" defaultValue={params.status}>
          {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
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
        <FieldLabel>Sort</FieldLabel>
        <NativeSelect name="sort" defaultValue={params.sort}>
          {(Object.keys(SORT_LABELS) as UserSort[]).map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="flex items-end md:col-span-2">
        <Button type="submit" variant="secondary" className="w-full sm:w-auto">
          Show accounts
        </Button>
      </div>
    </form>
  );
}
