import type { PrismaClient, RequestStatus } from "@/generated/prisma/client";
import type { TimelineEvent } from "@/components/app/timeline";
import { routeFromHistory } from "@/features/dashboard/student-dashboard";
import { canAssign, commentBlock, statusChoices, type Actor } from "@/lib/authz/request-rules";
import { visibleRequests } from "@/lib/authz/scope";

/** `REQ-<year>-<six digits>` (design §6.2). Anything else is never looked up. */
export const REQUEST_NUMBER = /^REQ-\d{4}-\d{6}$/;

export type RequestDetails = {
  id: number;
  requestNumber: string;
  title: string;
  description: string;
  location: string | null;
  status: RequestStatus;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  serviceName: string;
  departmentName: string;
  /** Who sent it. Staff see this; for a student it is themselves. */
  student: { fullName: string; studentCode: string | null };
  /** Only a name: nobody sees staff usernames, employee ids or account ids here. */
  assignee: { fullName: string } | null;
  /** Whether the viewer is the assigned Staff Member. */
  assignedToViewer: boolean;
  /** The statuses passed through and when, for the route track (ISO strings). */
  path: RequestStatus[];
  dates: Partial<Record<RequestStatus, string>>;
  /** Creation, status changes, assignments and comments, oldest first. */
  events: TimelineEvent[];
  /** Whether the viewer may comment now, and if not, why (design §6.1, §7). */
  canComment: boolean;
  commentBlock: "final" | "notAssigned" | null;
  /** The next statuses the viewer may choose; empty for students and onlookers. */
  statusChoices: RequestStatus[];
  /** Whether the viewer may assign or reassign it now (an admin, while it is open). */
  canAssign: boolean;
  /**
   * The assignee's account id, for an admin's assignment form only (it names who the page
   * showed). Null for everyone else, who never see account ids.
   */
  assigneeIdForAdmin: string | null;
};

type Person = {
  id: string;
  fullName: string;
  role: "STUDENT" | "STAFF" | "ADMIN";
  department: { name: string } | null;
};
const PERSON = {
  select: {
    id: true,
    fullName: true,
    role: true,
    department: { select: { name: true } },
  },
} as const;

/**
 * Whether the viewer may open this Request (design §7): checked before a page starts, so a
 * Request the viewer may not see answers 404 exactly like one that doesn't exist.
 */
export async function canOpenRequest(
  db: PrismaClient,
  actor: Actor,
  requestNumber: string,
): Promise<boolean> {
  if (!REQUEST_NUMBER.test(requestNumber)) return false;
  const found = await db.serviceRequest.findFirst({
    where: { requestNumber, ...visibleRequests(actor) },
    select: { id: true },
  });
  return found !== null;
}

/**
 * One Request as the viewer may see it (US-06, US-09, UFR-09, UFR-10): a student's own, or
 * any of a staff member's department. A Request outside that and an unknown number both give
 * null, so a page can't tell them apart.
 */
export async function getRequestFor(
  db: PrismaClient,
  actor: Actor,
  requestNumber: string,
): Promise<RequestDetails | null> {
  if (!REQUEST_NUMBER.test(requestNumber)) return null;
  const request = await db.serviceRequest.findFirst({
    where: { requestNumber, ...visibleRequests(actor) },
    select: {
      id: true,
      requestNumber: true,
      title: true,
      description: true,
      location: true,
      status: true,
      rejectionReason: true,
      createdAt: true,
      updatedAt: true,
      studentId: true,
      assignedStaffId: true,
      student: { select: { fullName: true, studentCode: true } },
      service: {
        select: {
          name: true,
          category: { select: { departmentId: true, department: { select: { name: true } } } },
        },
      },
      assignedStaff: { select: { fullName: true } },
      history: {
        orderBy: [{ changedAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          kind: true,
          newStatus: true,
          note: true,
          changedAt: true,
          changedBy: PERSON,
          assignedTo: PERSON,
        },
      },
      comments: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, content: true, createdAt: true, author: PERSON },
      },
    },
  });
  if (!request) return null;

  const name = (person: Person) => (person.id === actor.id ? "You" : person.fullName);
  const events: { order: number; event: TimelineEvent }[] = [];
  let assignee: string | null = null;
  for (const row of request.history) {
    const base = { id: `h${row.id}`, at: row.changedAt.toISOString(), actor: name(row.changedBy) };
    const order = row.changedAt.getTime();
    switch (row.kind) {
      case "CREATED":
        events.push({ order, event: { ...base, kind: "created" } });
        break;
      case "STATUS_CHANGED":
        if (row.newStatus)
          events.push({
            order,
            event: { ...base, kind: "status", to: row.newStatus, note: row.note ?? undefined },
          });
        break;
      case "ASSIGNED":
        assignee = row.assignedTo ? row.assignedTo.fullName : null;
        events.push({
          order,
          event: { ...base, kind: "assigned", assignee: assignee ?? "a staff member" },
        });
        break;
      case "UNASSIGNED":
        events.push({
          order,
          event: { ...base, kind: "unassigned", assignee: assignee ?? "the assigned staff member" },
        });
        assignee = null;
        break;
    }
  }
  for (const comment of request.comments) {
    events.push({
      order: comment.createdAt.getTime(),
      event: {
        id: `c${comment.id}`,
        kind: "comment",
        at: comment.createdAt.toISOString(),
        actor: name(comment.author),
        role: roleLabel(comment.author, actor),
        text: comment.content,
      },
    });
  }
  // Stable: a comment written in the same millisecond as a status change follows it.
  events.sort((a, b) => a.order - b.order);

  const facts = {
    studentId: request.studentId,
    departmentId: request.service.category.departmentId,
    assignedStaffId: request.assignedStaffId,
    status: request.status,
  };
  const block = commentBlock(actor, facts);
  const statusHistory = request.history.map((row) => ({
    kind: row.kind,
    newStatus: row.newStatus,
    changedAt: row.changedAt,
  }));
  return {
    id: request.id,
    requestNumber: request.requestNumber,
    title: request.title,
    description: request.description,
    location: request.location,
    status: request.status,
    rejectionReason: request.rejectionReason,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    serviceName: request.service.name,
    departmentName: request.service.category.department.name,
    assignee: request.assignedStaff ? { fullName: request.assignedStaff.fullName } : null,
    ...routeFromHistory(request.createdAt, statusHistory, request.status),
    events: events.map(({ event }) => event),
    student: request.student,
    assignedToViewer: request.assignedStaffId === actor.id,
    canComment: block === null,
    commentBlock: block,
    statusChoices: statusChoices(actor, facts),
    canAssign: canAssign(actor, facts),
    assigneeIdForAdmin: actor.role === "ADMIN" ? request.assignedStaffId : null,
  };
}

/** Who a comment's author is, in the viewer's terms; nothing for the viewer's own. */
function roleLabel(author: Person, viewer: Actor): string | undefined {
  if (author.id === viewer.id) return undefined;
  if (author.role === "ADMIN") return "Administrator";
  if (author.role === "STAFF") return author.department?.name ?? "Staff";
  return "Student";
}
