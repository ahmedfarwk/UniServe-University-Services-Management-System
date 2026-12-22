import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, UserRoundPlus, Users } from "lucide-react";

import { DepartmentBoard } from "@/components/app/department-board";
import { departmentKind } from "@/components/app/department-sign";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { PasswordChangedToast } from "@/components/app/password-changed-toast";
import { Code } from "@/components/app/request-number";
import { RoleShell } from "@/components/app/role-shell";
import { STATUS_META } from "@/components/app/status";
import { TrendChart } from "@/components/app/trend-chart";
import { Button } from "@/components/ui/button";
import { CategoryTable } from "@/features/admin/components/category-table";
import { getAdminDashboard } from "@/features/admin/dashboard";
import { adminRequestsAddress } from "@/features/admin/requests-params";
import type { Actor } from "@/lib/authz/request-rules";
import { requireCapability } from "@/lib/authz/require";
import type { RequestStatus } from "@/lib/domain/status";
import { formatAge, formatDate, formatNumber, formatTime } from "@/lib/format";
import { db } from "@/lib/prisma";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminOverview({ searchParams }: PageProps<"/admin">) {
  const [user, params] = await Promise.all([
    requireCapability("viewDashboard", { returnTo: "/admin" }),
    searchParams,
  ]);
  return (
    <RoleShell user={user} current="/admin">
      <Overview actor={user} />
      {params.passwordChanged === "1" ? <PasswordChangedToast /> : null}
    </RoleShell>
  );
}

const LINK =
  "rounded-control font-semibold text-petrol-700 underline underline-offset-2 hover:text-petrol-800 focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:outline-none";

async function Overview({ actor }: { actor: Actor }) {
  const now = new Date();
  const d = await getAdminDashboard(db, actor, now);
  // Only an admin reaches this page; the figures are null for anyone else.
  if (!d) return null;
  const asOf = d.asOf;

  // Two time scopes, never mixed in one row: what is open now, and what closed recently.
  const groups: {
    id: string;
    title: string;
    figures: { status: RequestStatus; value: number; href: string }[];
  }[] = [
    {
      id: "open-now",
      title: "Open now",
      figures: [
        {
          status: "PENDING",
          value: d.requests.PENDING,
          href: adminRequestsAddress({ status: "PENDING" }),
        },
        {
          status: "IN_PROGRESS",
          value: d.requests.IN_PROGRESS,
          href: adminRequestsAddress({ status: "IN_PROGRESS" }),
        },
      ],
    },
    {
      id: "closed-30",
      title: "Closed in the last 30 days",
      figures: [
        {
          status: "COMPLETED",
          value: d.closed30d.COMPLETED,
          href: adminRequestsAddress({
            status: "COMPLETED",
            sort: "updated",
            closedRecently: true,
          }),
        },
        {
          status: "REJECTED",
          value: d.closed30d.REJECTED,
          href: adminRequestsAddress({ status: "REJECTED", sort: "updated", closedRecently: true }),
        },
      ],
    },
  ];

  return (
    <>
      <PageHeader
        title="Overview"
        description={`How requests are moving across the university, as of ${formatDate(asOf)}, ${formatTime(asOf)}.`}
      />

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {groups.map((g) => (
          <section
            key={g.id}
            aria-labelledby={g.id}
            className="rounded-panel border border-line bg-surface"
          >
            <h2
              id={g.id}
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
                      "relative flex flex-col-reverse gap-1.5 px-5 py-4 hover:bg-paper/60",
                      i === 1 && "border-l border-line",
                    )}
                  >
                    <dt className={cn("flex items-center gap-1.5 text-small font-semibold", text)}>
                      <Icon aria-hidden="true" className="size-4" />
                      <Link
                        href={f.href}
                        // The label first (as seen), then the figure and its time scope.
                        aria-label={`${label}: ${formatNumber(f.value)}, ${g.title.toLowerCase()}`}
                        className="outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700 focus-visible:after:ring-inset"
                      >
                        {label}
                      </Link>
                    </dt>
                    <dd className="text-title-lg leading-none font-bold text-ink tabular-nums">
                      {formatNumber(f.value)}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-3 rounded-panel border border-line bg-surface px-5 py-4 text-small text-ink lg:flex-row lg:items-center lg:justify-between">
        <p className="flex items-start gap-2.5">
          <UserRoundPlus aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />
          {d.requests.unassigned === 0 ? (
            <span>Every open request has someone assigned.</span>
          ) : (
            <span>
              <b className="font-bold">{formatNumber(d.requests.unassigned)}</b>{" "}
              {d.requests.unassigned === 1 ? "open request isn’t" : "open requests aren’t"} assigned
              to anyone yet.{" "}
              <Link href={adminRequestsAddress({ assignment: "unassigned" })} className={LINK}>
                Show {d.requests.unassigned === 1 ? "it" : "them"}
              </Link>
            </span>
          )}
        </p>
        <p className="flex items-start gap-2.5 text-ink-muted">
          <Users aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            {`${formatNumber(d.requests.total)} ${d.requests.total === 1 ? "request" : "requests"} in all. ${formatNumber(d.users.total)} accounts: ${formatNumber(d.users.students)} students, ${formatNumber(d.users.staff)} staff, ${formatNumber(d.users.admins)} ${d.users.admins === 1 ? "admin" : "admins"} active; ${formatNumber(d.users.inactive)} deactivated.`}{" "}
            <Link href="/admin/users" className={LINK}>
              Manage accounts
            </Link>
          </span>
        </p>
      </div>

      <Panel className="mt-6 overflow-hidden">
        <Panel.Header
          title="Departments"
          description="Open work by department. Unassigned requests wait for you to assign them. The typical time to complete is the median over the last 90 days."
        />
        {d.departments.length === 0 ? (
          <EmptyState icon={Users} title="No departments yet">
            Departments appear here once they are set up.
          </EmptyState>
        ) : (
          <DepartmentBoard
            rows={d.departments.map((r) => ({
              kind: departmentKind(r.name),
              name: r.name,
              pending: r.pending,
              inProgress: r.inProgress,
              unassigned: r.unassigned,
              oldestWaitingSince: r.oldestWaitingSince,
              completed30d: r.completed30d,
              medianDaysToComplete: r.medianDaysToComplete,
              href: adminRequestsAddress({ departmentId: r.id }),
              unassignedHref: adminRequestsAddress({
                departmentId: r.id,
                assignment: "unassigned",
              }),
            }))}
            now={asOf}
          />
        )}
      </Panel>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel>
          <Panel.Header
            title="Weekly flow"
            description="Requests submitted and completed each week, Monday to Sunday."
          />
          <Panel.Body>
            <TrendChart
              data={d.weekly}
              caption="Requests submitted and completed per week, last 8 weeks. The last week is this week so far."
            />
          </Panel.Body>
        </Panel>

        <Panel>
          <Panel.Header
            title="Waiting longest"
            description="Open, and not assigned to anyone yet."
          />
          {d.waitingLongest.length === 0 ? (
            <EmptyState icon={CircleCheck} title="Nothing is waiting">
              Every open request has someone assigned.
            </EmptyState>
          ) : (
            <ul>
              {d.waitingLongest.map((a) => (
                <li
                  key={a.requestNumber}
                  className="flex flex-col gap-2 border-b border-line px-5 py-4 last:border-b-0"
                >
                  <div className="flex items-center justify-between gap-3">
                    <Code className="text-caption text-ink-muted">{a.requestNumber}</Code>
                    <span className="text-caption font-semibold text-ink">
                      <span className="sr-only">Sent </span>
                      {formatAge(a.createdAt, asOf)}
                    </span>
                  </div>
                  <Link
                    href={`/requests/${a.requestNumber}`}
                    prefetch={false}
                    className="rounded-control text-small font-semibold break-words text-ink hover:text-petrol-700 hover:underline focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:outline-none"
                  >
                    {a.title}
                  </Link>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-caption text-ink-muted">{a.departmentName}</span>
                    <Button asChild variant="secondary" size="sm" className="max-lg:h-11">
                      <Link
                        href={`/requests/${a.requestNumber}#assign`}
                        prefetch={false}
                        aria-label={`Assign staff to ${a.requestNumber}`}
                      >
                        Assign staff
                      </Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel className="mt-6 overflow-hidden">
        <Panel.Header
          title="Service categories"
          description="Where every category’s requests stand. Open one to see its requests."
        />
        {d.categories.length === 0 ? (
          <EmptyState icon={Users} title="No service categories yet">
            Categories appear here once they are set up.
          </EmptyState>
        ) : (
          <CategoryTable rows={d.categories} />
        )}
      </Panel>
    </>
  );
}
