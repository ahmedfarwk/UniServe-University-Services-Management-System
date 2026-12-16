import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";

import { DepartmentSign } from "@/components/app/department-sign";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { RouteTrack } from "@/components/app/route-track";
import { STATUS_META } from "@/components/app/status";
import { StatusBadge } from "@/components/app/status-badge";
import { StudentShell } from "@/components/app/student-shell";
import { Button } from "@/components/ui/button";
import { formatAge, formatShortDate } from "@/lib/format";

import {
  CATEGORIES,
  MY_FINISHED,
  MY_REQUESTS,
  NOTIFICATIONS,
  NOW,
  STUDENT,
  STUDENT_NAV,
} from "../../_data";
import { guardDesignPreview } from "../../_gate";

export const metadata: Metadata = { title: "Student home (preview)" };

export default async function StudentHomePreview() {
  await guardDesignPreview();
  return (
    <StudentShell nav={STUDENT_NAV} current="/home" user={STUDENT}>
      <PageHeader
        title="Good morning, Omar"
        description="2 requests are moving. Nothing needs your reply."
      >
        <Button asChild>
          <Link href="/services">
            <Plus aria-hidden="true" />
            New request
          </Link>
        </Button>
      </PageHeader>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby="moving">
            <h2 id="moving" className="mb-3 text-section font-bold">
              On the way
            </h2>
            <ul className="flex flex-col gap-3">
              {MY_REQUESTS.map((r) => (
                <li key={r.number}>
                  <Link
                    href={`/requests/${r.number}`}
                    className="group block rounded-panel border border-line bg-surface p-5 transition-[border-color] duration-150 hover:border-petrol-700"
                  >
                    <div className="flex items-start gap-4">
                      <DepartmentSign kind={r.departmentKind} className="max-sm:hidden" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-muted">
                          <Code>{r.number}</Code>
                          <span>{r.department}</span>
                        </div>
                        <p
                          id={`${r.number}-title`}
                          className="mt-1 font-bold text-ink group-hover:text-petrol-700"
                        >
                          {r.title}
                        </p>
                        <span id={`${r.number}-status`} className="sr-only">
                          {`, ${STATUS_META[r.path.at(-1)!].label}`}
                        </span>
                      </div>
                      <ChevronRight
                        aria-hidden="true"
                        className="mt-1 size-5 shrink-0 text-ink-muted transition-transform duration-150 group-hover:translate-x-0.5"
                      />
                    </div>
                    <RouteTrack path={r.path} dates={r.dates} className="mt-5" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="start">
            <h2 id="start" className="mb-3 text-section font-bold">
              Start a request
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {CATEGORIES.map((c) => (
                <li key={c.kind}>
                  <Link
                    href="/services"
                    className="flex h-full items-center gap-4 rounded-panel border border-line bg-surface p-4 transition-[border-color] duration-150 hover:border-petrol-700"
                  >
                    <DepartmentSign kind={c.kind} size="lg" />
                    <span className="min-w-0">
                      <span className="block font-bold text-ink">{c.name}</span>
                      <span className="block text-small text-ink-muted">{c.examples}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="flex flex-col gap-6">
          <Panel>
            <Panel.Header title="Notifications">
              <Link
                href="/notifications"
                className="text-small font-semibold text-petrol-700 underline-offset-2 hover:underline"
              >
                See all
              </Link>
            </Panel.Header>
            <ul>
              {NOTIFICATIONS.map((n) => (
                <li
                  key={n.id}
                  className="flex gap-3 border-b border-line px-5 py-3.5 last:border-b-0"
                >
                  <span
                    aria-hidden="true"
                    className={
                      n.unread
                        ? "mt-2 size-2 shrink-0 rounded-full bg-petrol-700"
                        : "mt-2 size-2 shrink-0"
                    }
                  />
                  <div className="min-w-0 text-small">
                    <p className={n.unread ? "font-semibold text-ink" : "text-ink-muted"}>
                      {n.unread ? <span className="sr-only">Unread: </span> : null}
                      {n.text}
                    </p>
                    <p className="mt-0.5 text-caption text-ink-muted">{formatAge(n.at, NOW)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel>
            <Panel.Header title="Recently finished" />
            <ul>
              {MY_FINISHED.map((r) => (
                <li key={r.number} className="border-b border-line px-5 py-3.5 last:border-b-0">
                  <Link href={`/requests/${r.number}`} className="group flex flex-col gap-2">
                    <span className="flex items-center justify-between gap-3">
                      <Code className="text-small text-ink-muted">{r.number}</Code>
                      <StatusBadge status={r.path.at(-1)!} />
                    </span>
                    <span className="text-small font-semibold text-ink group-hover:text-petrol-700">
                      {r.title}
                    </span>
                    <span className="text-caption text-ink-muted">
                      Closed {formatShortDate(r.updatedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </StudentShell>
  );
}
