import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Inbox, Search } from "lucide-react";

import { Table, TableFrame, Td, Th, Tr } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { RouteTrack } from "@/components/app/route-track";
import { StatusBadge } from "@/components/app/status-badge";
import { WorkShell } from "@/components/app/work-shell";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { formatAge } from "@/lib/format";

import { NOW, QUEUE, STAFF, STAFF_NAV, type QueueRow } from "../../_data";
import { guardDesignPreview } from "../../_gate";

export const metadata: Metadata = { title: "Department queue (preview)" };

const VIEWS = [
  { value: "mine", label: "Assigned to me" },
  { value: "department", label: "My department" },
] as const;

export default async function StaffQueuePreview({
  searchParams,
}: PageProps<"/preview/screens/staff-queue">) {
  await guardDesignPreview();
  const { view: rawView, empty } = await searchParams;
  const view = rawView === "department" ? "department" : "mine";
  const all = empty === "1" ? [] : QUEUE;
  // Oldest first: the request that has waited longest is the one to pick up next.
  const rows = (view === "mine" ? all.filter((r) => r.assignee === STAFF.name) : all).toSorted(
    (a, b) => Date.parse(a.waitingSince) - Date.parse(b.waitingSince),
  );
  const counts = {
    mine: all.filter((r) => r.assignee === STAFF.name).length,
    department: all.length,
  };
  const unassigned = all.filter((r) => !r.assignee).length;

  return (
    <WorkShell nav={STAFF_NAV} current="/queue" user={STAFF}>
      <PageHeader
        title="IT Services queue"
        description={
          all.length === 0
            ? "Nothing is open in your department."
            : `${all.length} open requests. ${unassigned === 0 ? "Everything is assigned." : `${unassigned} aren't assigned to anyone yet.`}`
        }
      />

      <nav aria-label="Queue views" className="mt-6 flex gap-1 border-b border-line">
        {VIEWS.map((v) => {
          const active = v.value === view;
          return (
            <Link
              key={v.value}
              href={`?view=${v.value}${empty === "1" ? "&empty=1" : ""}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative -mb-px flex h-11 items-center gap-2 border-b-[3px] px-3 text-small font-semibold transition-[color,border-color] duration-150",
                active
                  ? "border-petrol-700 text-ink"
                  : "border-transparent text-ink-muted hover:border-line hover:text-ink",
              )}
            >
              {v.label}
              <span className="rounded-full bg-paper px-2 text-caption text-ink-muted tabular-nums">
                {counts[v.value]}
              </span>
            </Link>
          );
        })}
      </nav>

      <form role="search" className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field className="sm:w-80">
          <FieldLabel>Search</FieldLabel>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-ink-muted"
            />
            <Input
              name="q"
              type="search"
              placeholder="Request number or title…"
              autoComplete="off"
              spellCheck={false}
              className="pl-9"
            />
          </div>
        </Field>
        <Field className="sm:w-48">
          <FieldLabel>Status</FieldLabel>
          <NativeSelect name="status" defaultValue="open">
            <option value="open">All open</option>
            <option value="PENDING">Pending</option>
            <option value="IN_PROGRESS">In progress</option>
          </NativeSelect>
        </Field>
      </form>

      <Panel className="mt-5 overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={
              view === "mine" ? "Nothing is assigned to you" : "Your department's queue is empty"
            }
          >
            New requests for IT Services appear here as soon as students submit them.
          </EmptyState>
        ) : (
          <>
            <TableFrame label="Open requests" className="max-md:hidden">
              <Table>
                <thead>
                  <tr>
                    <Th>Request</Th>
                    <Th className="max-lg:hidden">Student</Th>
                    <Th>Status</Th>
                    <Th>Assigned to</Th>
                    <Th>Waiting since</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Tr key={r.number}>
                      <Td className="max-w-[340px]">
                        <Code className="text-caption text-ink-muted">{r.number}</Code>
                        <Link
                          href={`/requests/${r.number}`}
                          className="mt-0.5 block font-semibold text-ink hover:text-petrol-700 hover:underline"
                        >
                          {r.title}
                        </Link>
                        <span className="text-caption text-ink-muted lg:hidden">{r.student}</span>
                      </Td>
                      <Td className="whitespace-nowrap max-lg:hidden">{r.student}</Td>
                      <Td>
                        <div className="flex flex-col items-start gap-2">
                          <StatusBadge status={r.status} />
                          <RouteTrack path={r.path} size="compact" />
                        </div>
                      </Td>
                      <Td className="whitespace-nowrap">
                        <Assignee row={r} />
                      </Td>
                      <Td className="whitespace-nowrap text-ink-muted">
                        {formatAge(r.waitingSince, NOW)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableFrame>

            <ul aria-label="Open requests" className="divide-y divide-line md:hidden">
              {rows.map((r) => (
                <li key={r.number} className="flex flex-col gap-2 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <Code className="text-caption text-ink-muted">{r.number}</Code>
                    <StatusBadge status={r.status} />
                  </div>
                  <Link
                    href={`/requests/${r.number}`}
                    className="font-semibold text-ink hover:text-petrol-700 hover:underline"
                  >
                    {r.title}
                  </Link>
                  <p className="flex flex-wrap gap-x-4 gap-y-1 text-small text-ink-muted">
                    <span>{r.student}</span>
                    <span>{formatAge(r.waitingSince, NOW)}</span>
                    <Assignee row={r} />
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </WorkShell>
  );
}

function Assignee({ row }: { row: QueueRow }) {
  return row.assignee ? (
    <span>{row.assignee === STAFF.name ? "You" : row.assignee}</span>
  ) : (
    <span className="font-semibold text-ink">Not assigned</span>
  );
}
