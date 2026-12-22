import Link from "next/link";

import { formatAge } from "@/lib/format";

import { Table, TableFrame, Td, Th, Tr } from "./data-table";
import { DepartmentSign } from "./department-sign";

export type DepartmentRow = {
  kind: string;
  name: string;
  pending: number;
  inProgress: number;
  unassigned: number;
  oldestWaitingSince: string | null;
  completed30d: number;
  /** Median days from sending to completion, recently; null when nothing was completed. */
  medianDaysToComplete?: number | null;
  /** The department's open requests in All requests, and those nobody has yet. */
  href?: string;
  unassignedHref?: string;
};

const LINK =
  "rounded-control font-semibold text-ink underline decoration-ink-muted/50 underline-offset-2 hover:text-petrol-700 hover:decoration-petrol-700 focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:outline-none";

function Name({ row }: { row: DepartmentRow }) {
  return row.href ? (
    <Link href={row.href} className={LINK}>
      {row.name}
    </Link>
  ) : (
    <span className="font-semibold text-ink">{row.name}</span>
  );
}

function Unassigned({ row }: { row: DepartmentRow }) {
  if (row.unassigned === 0) return <span className="text-ink-muted">0</span>;
  return row.unassignedHref ? (
    <Link
      href={row.unassignedHref}
      className={`${LINK} inline-flex min-h-6 min-w-6 items-center justify-center font-bold`}
      aria-label={`${row.unassigned} not assigned in ${row.name}`}
    >
      {row.unassigned}
    </Link>
  ) : (
    <b className="font-bold text-ink">{row.unassigned}</b>
  );
}

function Typical({ days }: { days: number | null | undefined }) {
  if (days === undefined) return null;
  return (
    <span className="block text-caption text-ink-muted">
      {days === null
        ? "No recent completions"
        : days < 1
          ? "Typically under 1 day"
          : `Typically ${days} ${days === 1 ? "day" : "days"}`}
    </span>
  );
}

/**
 * One row per department: what is open, what nobody has picked up, how long the
 * oldest has waited. The bar compares open work across departments; its numbers
 * sit beside it, so the bar never carries a value alone.
 */
export function DepartmentBoard({ rows, now }: { rows: DepartmentRow[]; now: string }) {
  const maxOpen = Math.max(1, ...rows.map((r) => r.pending + r.inProgress));
  return (
    <>
      <ul
        aria-label="Bar colours"
        className="flex flex-wrap gap-x-5 gap-y-1 px-5 pb-3 text-caption text-ink-muted max-md:hidden"
      >
        <li className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-pending" />
          Pending
        </li>
        <li className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-progress" />
          In progress
        </li>
      </ul>
      <TableFrame label="Departments" className="max-md:hidden">
        <Table>
          <thead>
            <tr>
              <Th>Department</Th>
              <Th className="lg:w-[36%]">Open requests</Th>
              <Th className="text-right">Not assigned</Th>
              <Th>Oldest waiting</Th>
              <Th className="text-right max-lg:hidden">Completed, 30 days</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const open = r.pending + r.inProgress;
              return (
                <Tr key={r.name}>
                  <Td>
                    <span className="flex items-center gap-3">
                      <DepartmentSign kind={r.kind} size="sm" />
                      <Name row={r} />
                    </span>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-3">
                      <b className="w-6 text-right text-body font-bold tabular-nums">{open}</b>
                      <div className="flex flex-1 flex-col gap-1.5">
                        <div
                          aria-hidden="true"
                          className="flex h-2 gap-0.5"
                          style={{ width: `${(open / maxOpen) * 100}%` }}
                        >
                          {r.pending > 0 ? (
                            <span
                              className="group/seg relative h-full bg-pending first:rounded-l-[1px] last:rounded-r-[4px]"
                              style={{ flexGrow: r.pending }}
                            >
                              <SegmentTip>{`${r.pending} pending`}</SegmentTip>
                            </span>
                          ) : null}
                          {r.inProgress > 0 ? (
                            <span
                              className="group/seg relative h-full bg-progress first:rounded-l-[1px] last:rounded-r-[4px]"
                              style={{ flexGrow: r.inProgress }}
                            >
                              <SegmentTip>{`${r.inProgress} in progress`}</SegmentTip>
                            </span>
                          ) : null}
                        </div>
                        <span className="text-caption whitespace-nowrap text-ink-muted tabular-nums">
                          {r.pending} pending, {r.inProgress} in progress
                        </span>
                      </div>
                    </div>
                  </Td>
                  <Td className="text-right tabular-nums">
                    <Unassigned row={r} />
                  </Td>
                  <Td className="whitespace-nowrap">
                    {r.oldestWaitingSince ? (
                      formatAge(r.oldestWaitingSince, now)
                    ) : (
                      <span className="text-ink-muted">Nothing waiting</span>
                    )}
                  </Td>
                  <Td className="text-right tabular-nums max-lg:hidden">
                    {r.completed30d}
                    <Typical days={r.medianDaysToComplete} />
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </TableFrame>

      <ul aria-label="Departments" className="divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={r.name} className="flex flex-col gap-3 p-4">
            <span className="flex items-center gap-3">
              <DepartmentSign kind={r.kind} size="sm" />
              <Name row={r} />
            </span>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-small">
              <div>
                <dt className="text-caption text-ink-muted">Open</dt>
                <dd className="tabular-nums">
                  {r.pending} pending, {r.inProgress} in progress
                </dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">Not assigned</dt>
                <dd className="tabular-nums">
                  <Unassigned row={r} />
                </dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">Oldest waiting</dt>
                <dd>
                  {r.oldestWaitingSince ? formatAge(r.oldestWaitingSince, now) : "Nothing waiting"}
                </dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">Completed, 30 days</dt>
                <dd className="tabular-nums">
                  {r.completed30d}
                  <Typical days={r.medianDaysToComplete} />
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

function SegmentTip({ children }: { children: string }) {
  return (
    <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-control bg-petrol-950 px-2 py-1 text-caption font-semibold whitespace-nowrap text-white opacity-0 shadow-float transition-opacity duration-150 group-hover/seg:opacity-100">
      {children}
    </span>
  );
}
