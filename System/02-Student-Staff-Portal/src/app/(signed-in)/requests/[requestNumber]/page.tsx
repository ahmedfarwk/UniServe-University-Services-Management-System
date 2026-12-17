import { type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ChevronLeft, CircleX, LayoutGrid, Lock, UserRoundX } from "lucide-react";

import { DepartmentSign, departmentKind } from "@/components/app/department-sign";
import { ForgetParams } from "@/components/app/forget-params";
import { FocusOnArrival } from "@/components/app/focus-on-arrival";
import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { RoleShell } from "@/components/app/role-shell";
import { RouteTrack } from "@/components/app/route-track";
import { STATUS_META } from "@/components/app/status";
import { StatusBadge } from "@/components/app/status-badge";
import { Timeline } from "@/components/app/timeline";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { markRequestRead } from "@/features/notifications/notifications";
import { viewMarksRead } from "@/features/notifications/view-marks-read";
import {
  canOpenRequest,
  getRequestFor,
  REQUEST_NUMBER,
  type RequestDetails,
} from "@/features/requests/request-details";
import type { Actor } from "@/lib/authz/request-rules";
import type { RequestStatus } from "@/lib/domain/status";
import { requireCapability } from "@/lib/authz/require";
import { formatDate, formatShortDate, formatTime } from "@/lib/format";
import { assignableStaff } from "@/features/requests/assign-request";
import { db } from "@/lib/prisma";

import { AssignPanel } from "./assign-panel";
import { CommentForm } from "./comment-form";
import { StatusActions } from "./status-actions";

const STATUSES: readonly string[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"];

/** Where each role came from: the back link and the current navigation item. */
const BACK = {
  STUDENT: { href: "/requests", label: "My requests" },
  STAFF: { href: "/queue", label: "Queue" },
  ADMIN: { href: "/admin/requests", label: "All requests" },
} as const;

export async function generateMetadata({
  params,
}: PageProps<"/requests/[requestNumber]">): Promise<Metadata> {
  // Only the number from the address: the title is never looked up for the tab.
  const { requestNumber } = await params;
  return { title: REQUEST_NUMBER.test(requestNumber) ? requestNumber : "Request not found" };
}

export default async function RequestPage({
  params,
  searchParams,
}: PageProps<"/requests/[requestNumber]">) {
  const [{ requestNumber }, query] = await Promise.all([params, searchParams]);
  const valid = REQUEST_NUMBER.test(requestNumber);
  const user = await requireCapability("viewRequest", {
    returnTo: valid ? `/requests/${requestNumber}` : "/requests",
  });
  // A request the viewer may not see answers 404 exactly like one that doesn't exist.
  if (!valid || !(await canOpenRequest(db, user, requestNumber))) notFound();
  // Opening a request answers its notifications. Done before the frame is drawn, so the
  // unread count in the navigation already agrees. Scoped to the student's own request, and
  // never when another site sent the viewer here.
  if (viewMarksRead(await headers())) await markRequestRead(db, user, requestNumber);
  const back = BACK[user.role];
  const updated =
    typeof query.updated === "string" && STATUSES.includes(query.updated)
      ? (query.updated as RequestStatus)
      : null;

  return (
    <RoleShell user={user} current={back.href}>
      <Link
        href={back.href}
        className="-ml-2 inline-flex h-11 items-center gap-1 rounded-button px-2 text-small font-semibold text-petrol-700 hover:bg-petrol-50"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        {back.label}
      </Link>
      <RequestContent
        viewer={user}
        requestNumber={requestNumber}
        commented={query.commented === "1"}
        updated={updated}
        assigned={typeof query.assigned === "string" ? query.assigned : null}
      />
    </RoleShell>
  );
}

async function RequestContent({
  viewer,
  requestNumber,
  commented,
  updated,
  assigned,
}: {
  viewer: Actor;
  requestNumber: string;
  commented: boolean;
  /** The status this viewer just chose; confirmed only while the request still has it. */
  updated: RequestStatus | null;
  /** Whom an admin just assigned it to; confirmed only while that person still has it. */
  assigned: string | null;
}) {
  const r = await getRequestFor(db, viewer, requestNumber);
  // A request the viewer may not see looks exactly like one that doesn't exist.
  if (!r) notFound();
  const admin = viewer.role === "ADMIN";
  // Staff and admins work on requests; they see who sent it, and get the work wording.
  const staff = viewer.role !== "STUDENT";
  const candidates = r.canAssign ? await assignableStaff(db, viewer, r.requestNumber) : [];
  // Who hears about an admin's change or comment (design §6.6): the student and the assignee.
  const told = r.assignee ? `${r.student.fullName} and ${r.assignee.fullName}` : r.student.fullName;
  const dates = Object.fromEntries(
    Object.entries(r.dates).map(([status, iso]) => [status, formatShortDate(iso)]),
  );

  return (
    <>
      <header className="mt-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Code className="text-body text-ink-muted">{r.requestNumber}</Code>
          <StatusBadge status={r.status} />
        </div>
        <h1 className="text-title font-bold break-words text-ink lg:text-title-lg">{r.title}</h1>
      </header>

      <section
        aria-label="Progress"
        className="mt-6 rounded-panel border border-line bg-surface px-5 pt-5 pb-4 sm:px-8"
      >
        <RouteTrack path={r.path} dates={dates} />
        <div className="mt-5 border-t border-line pt-4 text-small text-ink">
          {admin ? (
            <AdminStatusSentence request={r} />
          ) : staff ? (
            <StaffStatusSentence request={r} />
          ) : (
            <StatusSentence request={r} />
          )}
        </div>
      </section>

      {staff && updated && updated === r.status ? (
        <div className="mt-4">
          <FocusOnArrival>
            <ForgetParams names={["updated"]} />
            <Notice tone="success" title={`Status changed to ${STATUS_META[updated].label}`}>
              {admin ? told : r.student.fullName} got a notification.
            </Notice>
          </FocusOnArrival>
        </div>
      ) : null}

      {admin && assigned && r.assignee && assigned === r.assigneeIdForAdmin ? (
        <div className="mt-4">
          <FocusOnArrival>
            <ForgetParams names={["assigned"]} />
            <Notice tone="success" title={`Assigned to ${r.assignee.fullName}`}>
              {r.assignee.fullName} and {r.student.fullName} got a notification.
            </Notice>
          </FocusOnArrival>
        </div>
      ) : null}

      {r.canAssign ? (
        <AssignPanel
          // A fresh form after each assignment, so the last choice and its errors don't linger.
          key={r.assigneeIdForAdmin ?? "nobody"}
          requestNumber={r.requestNumber}
          departmentName={r.departmentName}
          studentName={r.student.fullName}
          current={
            r.assignee && r.assigneeIdForAdmin
              ? { id: r.assigneeIdForAdmin, fullName: r.assignee.fullName }
              : null
          }
          staff={candidates}
        />
      ) : null}

      {r.statusChoices.length > 0 ? (
        <StatusActions
          // A fresh panel for each status, so nothing typed for the last step lingers.
          key={r.status}
          requestNumber={r.requestNumber}
          status={r.status}
          choices={r.statusChoices}
          studentName={r.student.fullName}
          admin={admin ? { assigneeName: r.assignee?.fullName ?? null } : null}
        />
      ) : null}

      {r.status === "REJECTED" && r.rejectionReason ? (
        <section
          aria-labelledby="rejection-title"
          className="mt-4 flex gap-3 rounded-panel border border-rejected-line bg-rejected-tint p-5 text-rejected-ink"
        >
          <CircleX aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0">
            <h2 id="rejection-title" className="font-bold">
              Why it was rejected
            </h2>
            <p className="mt-1 break-words whitespace-pre-line text-ink">{r.rejectionReason}</p>
          </div>
        </section>
      ) : null}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="history" className="min-w-0">
          <h2 id="history" className="mb-4 text-section font-bold text-ink">
            History and comments
          </h2>
          <Timeline events={r.events} />

          <div className="mt-8 flex flex-col gap-4">
            {commented ? (
              <FocusOnArrival>
                <ForgetParams names={["commented"]} />
                <Notice tone="success" title="Comment posted">
                  {admin
                    ? `${told} will get a notification.`
                    : staff
                      ? `${r.student.fullName} will get a notification.`
                      : r.assignee
                        ? `${r.assignee.fullName} will get a notification.`
                        : `${r.departmentName} will see it when they pick up the request.`}
                </Notice>
              </FocusOnArrival>
            ) : null}
            {r.canComment ? (
              <CommentForm
                requestNumber={r.requestNumber}
                audience={
                  admin
                    ? `${told} will get a notification.`
                    : staff
                      ? `${r.student.fullName} will get a notification and can reply here.`
                      : `Staff in ${r.departmentName} can read it and reply here.`
                }
              />
            ) : r.commentBlock === "notAssigned" ? (
              <NotYourRequest assignee={r.assignee?.fullName ?? null} />
            ) : (
              <ClosedForComments status={r.status} staff={staff} />
            )}
          </div>
        </section>

        <aside aria-label="Request details">
          <Panel>
            <Panel.Header title="Details" headingLevel="h2" />
            <dl className="flex flex-col divide-y divide-line text-small">
              {staff ? (
                <Detail term="Student">
                  <span className="block font-semibold break-words">{r.student.fullName}</span>
                  {r.student.studentCode ? (
                    <Code className="text-caption text-ink-muted">{r.student.studentCode}</Code>
                  ) : null}
                </Detail>
              ) : null}
              <Detail term="Service">
                <span className="flex items-center gap-2.5">
                  <DepartmentSign kind={departmentKind(r.departmentName)} size="sm" />
                  <span className="min-w-0 break-words">{r.serviceName}</span>
                </span>
              </Detail>
              <Detail term="Department">{r.departmentName}</Detail>
              <Detail term="Assigned to">
                {r.assignedToViewer ? (
                  <span className="font-semibold">You</span>
                ) : r.assignee ? (
                  r.assignee.fullName
                ) : (
                  <span className="text-ink-muted">Not assigned yet</span>
                )}
              </Detail>
              {r.location ? (
                <Detail term="Location">
                  <span className="break-words">{r.location}</span>
                </Detail>
              ) : null}
              <Detail term="Sent">
                <When at={r.createdAt} />
              </Detail>
              <Detail term="Last updated">
                <When at={r.updatedAt} />
              </Detail>
              <Detail term="Description">
                <span className="block break-words whitespace-pre-line">{r.description}</span>
              </Detail>
            </dl>
          </Panel>
        </aside>
      </div>
    </>
  );
}

/** Where the request is, in one sentence, and what happens next. */
function StatusSentence({ request: r }: { request: RequestDetails }) {
  const next = "You’ll get a notification when its status changes.";
  switch (r.status) {
    case "PENDING":
      return r.assignee ? (
        <p>
          <b className="font-semibold">{r.assignee.fullName}</b> in {r.departmentName} will handle
          it. {next}
        </p>
      ) : (
        <p>
          Waiting for {r.departmentName} to pick it up. {next}
        </p>
      );
    case "IN_PROGRESS":
      return r.assignee ? (
        <p>
          <b className="font-semibold">{r.assignee.fullName}</b> in {r.departmentName} is working on
          it. {next}
        </p>
      ) : (
        <p>
          {r.departmentName} is working on it. {next}
        </p>
      );
    case "COMPLETED":
      return <p>{r.departmentName} completed this request. It’s closed now.</p>;
    case "REJECTED":
      return <p>{r.departmentName} rejected this request. The reason is below.</p>;
  }
}

/** What an admin sees: who has it, and what they can do about it. */
function AdminStatusSentence({ request: r }: { request: RequestDetails }) {
  if (r.status === "COMPLETED") return <p>Completed. The request is closed.</p>;
  if (r.status === "REJECTED") return <p>Rejected. The student can read the reason below.</p>;
  return r.assignee ? (
    <p>
      <b className="font-semibold">{r.assignee.fullName}</b>{" "}
      {r.status === "PENDING" ? "has this request and hasn’t started yet." : "is working on it."}
    </p>
  ) : (
    <p>
      <b className="font-semibold">Not assigned yet.</b> Assign it to someone in {r.departmentName}{" "}
      so work can start, or reject it with a reason.
    </p>
  );
}

/** What a staff member sees of a request in their department, by who has it. */
function StaffStatusSentence({ request: r }: { request: RequestDetails }) {
  if (r.status === "COMPLETED") return <p>Completed. The request is closed.</p>;
  if (r.status === "REJECTED") return <p>Rejected. The student can read the reason below.</p>;
  if (r.assignedToViewer) {
    return r.status === "PENDING" ? (
      <p>
        <b className="font-semibold">Assigned to you.</b> Start work when you pick it up, or reject
        it with a reason.
      </p>
    ) : (
      <p>
        <b className="font-semibold">You’re working on it.</b> Mark it completed when it’s done.
      </p>
    );
  }
  return r.assignee ? (
    <p>
      <b className="font-semibold">{r.assignee.fullName}</b> has this request. Only they can change
      its status or comment.
    </p>
  ) : (
    <p>
      <b className="font-semibold">Not assigned yet.</b> An administrator assigns requests; until
      then nobody can start work on it.
    </p>
  );
}

function NotYourRequest({ assignee }: { assignee: string | null }) {
  return (
    <div className="flex items-start gap-4 rounded-panel border border-line bg-surface p-5">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-paper text-ink-muted"
      >
        <UserRoundX className="size-5" />
      </span>
      <div className="min-w-0 text-small">
        <h3 className="font-bold text-ink">Only the assigned staff member can comment</h3>
        <p className="mt-0.5 text-ink-muted">
          {assignee
            ? `${assignee} has this request. You can read it and its history.`
            : "Nobody is assigned yet. You can read it and its history; an administrator assigns it."}
        </p>
      </div>
    </div>
  );
}

function ClosedForComments({
  status,
  staff,
}: {
  status: RequestDetails["status"];
  staff: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-panel border border-line bg-surface p-5 sm:flex-row sm:items-center">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-paper text-ink-muted"
      >
        <Lock className="size-5" />
      </span>
      <div className="min-w-0 flex-1 text-small">
        <h3 className="font-bold text-ink">Closed for comments</h3>
        <p className="mt-0.5 text-ink-muted">
          {status === "COMPLETED"
            ? "This request is completed, so it takes no new comments."
            : "This request was rejected, so it takes no new comments."}{" "}
          {staff ? null : "If you still need help, send a new request."}
        </p>
      </div>
      {staff ? null : (
        <Button asChild variant="secondary" size="sm">
          <Link href="/services">
            <LayoutGrid aria-hidden="true" />
            Browse services
          </Link>
        </Button>
      )}
    </div>
  );
}

function When({ at }: { at: Date }) {
  const iso = at.toISOString();
  return (
    <time dateTime={iso} className="tabular-nums">
      {formatDate(iso)}, {formatTime(iso)}
    </time>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 px-5 py-3">
      <dt className="text-caption font-semibold text-ink-muted">{term}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
