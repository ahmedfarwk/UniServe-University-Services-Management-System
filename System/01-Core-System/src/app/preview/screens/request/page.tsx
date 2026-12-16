import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { DepartmentSign } from "@/components/app/department-sign";
import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { RouteTrack } from "@/components/app/route-track";
import { StatusBadge } from "@/components/app/status-badge";
import { StudentShell } from "@/components/app/student-shell";
import { Timeline } from "@/components/app/timeline";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { formatDate, formatTime } from "@/lib/format";

import { MY_REQUESTS, REQUEST_EVENTS, STUDENT, STUDENT_NAV } from "../../_data";
import { guardDesignPreview } from "../../_gate";

export const metadata: Metadata = { title: "Request details (preview)" };

export default async function RequestPreview() {
  await guardDesignPreview();
  const r = MY_REQUESTS[0]!;
  const status = r.path.at(-1)!;
  return (
    <StudentShell nav={STUDENT_NAV} current="/requests" user={STUDENT}>
      <Link
        href="/requests"
        className="-ml-2 inline-flex h-11 items-center gap-1 rounded-button px-2 text-small font-semibold text-petrol-700 hover:bg-petrol-50"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        My requests
      </Link>

      <header className="mt-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Code className="text-body text-ink-muted">{r.number}</Code>
          <StatusBadge status={status} />
        </div>
        <h1 className="text-title font-bold lg:text-title-lg">{r.title}</h1>
      </header>

      <section
        aria-label="Progress"
        className="mt-6 rounded-panel border border-line bg-surface px-5 pt-5 pb-4 sm:px-8"
      >
        <RouteTrack path={r.path} dates={r.dates} />
        <p className="mt-5 border-t border-line pt-4 text-small text-ink">
          <b className="font-semibold">{r.assignee}</b> in {r.department} is working on it.
          You&rsquo;ll get a notification when the status changes.
        </p>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="history" className="min-w-0">
          <h2 id="history" className="mb-4 text-section font-bold">
            History and comments
          </h2>
          <Timeline events={REQUEST_EVENTS} />

          <form className="mt-8 flex flex-col gap-3 rounded-panel border border-line bg-surface p-5">
            <Field hint="Staff in IT Services can read and reply. Up to 2,000 characters.">
              <FieldLabel>Add a comment</FieldLabel>
              <Textarea name="comment" rows={3} maxLength={2000} autoComplete="off" />
            </Field>
            <div>
              <Button type="button">Post comment</Button>
            </div>
          </form>
        </section>

        <aside className="max-lg:order-first">
          <Panel>
            <Panel.Header title="Details" headingLevel="h2" />
            <dl className="flex flex-col divide-y divide-line text-small">
              <Detail term="Service">
                <span className="flex items-center gap-2.5">
                  <DepartmentSign kind={r.departmentKind} size="sm" />
                  {r.service}
                </span>
              </Detail>
              <Detail term="Department">{r.department}</Detail>
              <Detail term="Assigned to">{r.assignee ?? "Not assigned yet"}</Detail>
              <Detail term="Submitted">
                {formatDate(r.submittedAt)}, {formatTime(r.submittedAt)}
              </Detail>
              <Detail term="Description">
                <span className="break-words whitespace-pre-line">
                  The Wi-Fi in Housing Block D keeps disconnecting. My laptop and phone both lose
                  the connection and need several minutes to reconnect.
                </span>
              </Detail>
            </dl>
          </Panel>
        </aside>
      </div>
    </StudentShell>
  );
}

function Detail({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 px-5 py-3">
      <dt className="text-caption font-semibold text-ink-muted">{term}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
