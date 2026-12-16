import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";

import { DepartmentBoard } from "@/components/app/department-board";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { STATUS_META } from "@/components/app/status";
import { TrendChart } from "@/components/app/trend-chart";
import { WorkShell } from "@/components/app/work-shell";
import { Button } from "@/components/ui/button";
import type { RequestStatus } from "@/lib/domain/status";
import { formatAge, formatDate, formatTime } from "@/lib/format";

import { ADMIN, ADMIN_NAV, ATTENTION, DEPARTMENTS, NOW, WEEKLY } from "../../_data";
import { guardDesignPreview } from "../../_gate";

export const metadata: Metadata = { title: "Overview (preview)" };

export default async function AdminPreview() {
  await guardDesignPreview();
  const sum = (pick: (d: (typeof DEPARTMENTS)[number]) => number) =>
    DEPARTMENTS.reduce((n, d) => n + pick(d), 0);
  // Two time scopes, never mixed in one row: what is open now, and what closed recently.
  const groups: { title: string; figures: { status: RequestStatus; value: number }[] }[] = [
    {
      title: "Open now",
      figures: [
        { status: "PENDING", value: sum((d) => d.pending) },
        { status: "IN_PROGRESS", value: sum((d) => d.inProgress) },
      ],
    },
    {
      title: "Closed in the last 30 days",
      figures: [
        { status: "COMPLETED", value: sum((d) => d.completed30d) },
        { status: "REJECTED", value: 5 },
      ],
    },
  ];

  return (
    <WorkShell nav={ADMIN_NAV} current="/admin" user={ADMIN}>
      <PageHeader
        title="Overview"
        description={`How requests are moving across the university, as of ${formatDate(NOW)}, ${formatTime(NOW)}.`}
      />

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {groups.map((g) => (
          <section
            key={g.title}
            aria-labelledby={`group-${g.figures[0]!.status}`}
            className="rounded-panel border border-line bg-surface"
          >
            <h2
              id={`group-${g.figures[0]!.status}`}
              className="border-b border-line px-5 py-3 text-small font-semibold text-ink-muted"
            >
              {g.title}
            </h2>
            <dl className="grid grid-cols-2">
              {g.figures.map((f, i) => {
                const { label, icon: Icon, text } = STATUS_META[f.status];
                return (
                  <div
                    key={f.status}
                    className={cn(
                      "flex flex-col-reverse gap-1.5 px-5 py-4",
                      i === 1 && "border-l border-line",
                    )}
                  >
                    <dt className={cn("flex items-center gap-1.5 text-small font-semibold", text)}>
                      <Icon aria-hidden="true" className="size-4" />
                      {label}
                    </dt>
                    <dd className="text-title-lg leading-none font-bold text-ink">{f.value}</dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}
      </div>

      <Panel className="mt-6 overflow-hidden">
        <Panel.Header
          title="Departments"
          description="Open work by department. Unassigned requests wait for you to assign them."
        />
        <DepartmentBoard rows={DEPARTMENTS} now={NOW} />
      </Panel>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel>
          <Panel.Header
            title="Weekly flow"
            description="Requests submitted and completed each week."
          />
          <Panel.Body>
            <TrendChart
              data={WEEKLY}
              caption="Requests submitted and completed per week, last 8 weeks. Sample data."
            />
          </Panel.Body>
        </Panel>

        <Panel>
          <Panel.Header title="Waiting longest" description="Not assigned to anyone yet." />
          <ul>
            {ATTENTION.map((a) => (
              <li
                key={a.number}
                className="flex flex-col gap-2 border-b border-line px-5 py-4 last:border-b-0"
              >
                <div className="flex items-center justify-between gap-3">
                  <Code className="text-caption text-ink-muted">{a.number}</Code>
                  <span className="text-caption font-semibold text-ink">
                    {formatAge(a.since, NOW)}
                  </span>
                </div>
                <Link
                  href={`/requests/${a.number}`}
                  className="text-small font-semibold text-ink hover:text-petrol-700 hover:underline"
                >
                  {a.title}
                </Link>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-caption text-ink-muted">{a.department}</span>
                  <Button variant="secondary" size="sm" className="max-lg:h-11">
                    Assign staff
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </WorkShell>
  );
}
