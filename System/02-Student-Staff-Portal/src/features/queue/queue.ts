import type { Prisma, PrismaClient, RequestStatus } from "@/generated/prisma/client";
import { containsText } from "@/lib/search";
import { routeFromHistory } from "@/features/dashboard/student-dashboard";
import type { Actor } from "@/lib/authz/request-rules";
import { visibleRequests } from "@/lib/authz/scope";

import { OPEN_STATUSES, type QueueParams } from "./queue-params";

export const QUEUE_PAGE_SIZE = 20;

export type QueueRow = {
  requestNumber: string;
  title: string;
  status: RequestStatus;
  serviceName: string;
  location: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Who sent it: a name and student code, never an account id. */
  student: { fullName: string; studentCode: string | null };
  /** Only a name; null while nobody is assigned. */
  assignee: { fullName: string } | null;
  assignedToMe: boolean;
  path: RequestStatus[];
  dates: Partial<Record<RequestStatus, string>>;
};

export type QueuePage = {
  rows: QueueRow[];
  /** Matches for the tab and search, by status (the status filter doesn't change these). */
  counts: Record<RequestStatus, number>;
  /** Matches for everything chosen. */
  total: number;
  /** Open requests on each tab, and in the department with nobody assigned, whatever the search. */
  tabs: { mine: number; department: number; unassigned: number };
  page: number;
  pageCount: number;
};

const ORDER: Record<QueueParams["sort"], Prisma.ServiceRequestOrderByWithRelationInput[]> = {
  oldest: [{ createdAt: "asc" }, { id: "asc" }],
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  updated: [{ updatedAt: "desc" }, { id: "desc" }],
};

const EMPTY: QueuePage = {
  rows: [],
  counts: { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, REJECTED: 0 },
  total: 0,
  tabs: { mine: 0, department: 0, unassigned: 0 },
  page: 1,
  pageCount: 1,
};

/**
 * The Department Queue (US-08, SFR-06, design §8.1): the signed-in staff member's own
 * Department only, through the same scope as the request page (lib/authz/scope.ts). "Assigned
 * to me" narrows it to their requests; "My department" shows every request of it, with who
 * has each one. Nothing on the page can widen the query.
 */
export async function listQueue(
  db: PrismaClient,
  actor: Actor,
  { view, query, status, unassignedOnly, sort, page }: QueueParams,
): Promise<QueuePage> {
  if (actor.role !== "STAFF" || actor.departmentId === null) return EMPTY;

  const department = visibleRequests(actor);
  const mine: Prisma.ServiceRequestWhereInput = { ...department, assignedStaffId: actor.id };
  const tab: Prisma.ServiceRequestWhereInput =
    view === "mine" ? mine : unassignedOnly ? { ...department, assignedStaffId: null } : department;
  const search: Prisma.ServiceRequestWhereInput = query
    ? {
        OR: [
          { requestNumber: containsText(query) },
          { title: containsText(query) },
          { service: { name: containsText(query) } },
          { student: { fullName: containsText(query) } },
          { student: { studentCode: containsText(query) } },
        ],
      }
    : {};
  const matching: Prisma.ServiceRequestWhereInput = { AND: [tab, search] };
  const statusFilter: Prisma.ServiceRequestWhereInput =
    status === "all" ? {} : status === "open" ? { status: { in: OPEN_STATUSES } } : { status };
  const shown: Prisma.ServiceRequestWhereInput = { AND: [matching, statusFilter] };
  const open = { status: { in: OPEN_STATUSES } };

  const [grouped, total, mineOpen, departmentOpen, unassignedOpen] = await Promise.all([
    db.serviceRequest.groupBy({ by: ["status"], where: matching, _count: { _all: true } }),
    db.serviceRequest.count({ where: shown }),
    db.serviceRequest.count({ where: { AND: [mine, open] } }),
    db.serviceRequest.count({ where: { AND: [department, open] } }),
    db.serviceRequest.count({ where: { AND: [department, open, { assignedStaffId: null }] } }),
  ]);
  const counts = { ...EMPTY.counts };
  for (const row of grouped) counts[row.status] = row._count._all;

  const pageCount = Math.max(1, Math.ceil(total / QUEUE_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const rows = await db.serviceRequest.findMany({
    where: shown,
    orderBy: ORDER[sort],
    skip: (current - 1) * QUEUE_PAGE_SIZE,
    take: QUEUE_PAGE_SIZE,
    select: {
      requestNumber: true,
      title: true,
      status: true,
      location: true,
      createdAt: true,
      updatedAt: true,
      assignedStaffId: true,
      service: { select: { name: true } },
      student: { select: { fullName: true, studentCode: true } },
      assignedStaff: { select: { fullName: true } },
      history: {
        where: { kind: "STATUS_CHANGED" },
        orderBy: [{ changedAt: "asc" }, { id: "asc" }],
        select: { kind: true, newStatus: true, changedAt: true },
      },
    },
  });

  return {
    rows: rows.map((r) => ({
      requestNumber: r.requestNumber,
      title: r.title,
      status: r.status,
      serviceName: r.service.name,
      location: r.location,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      student: r.student,
      assignee: r.assignedStaff ? { fullName: r.assignedStaff.fullName } : null,
      assignedToMe: r.assignedStaffId === actor.id,
      ...routeFromHistory(r.createdAt, r.history, r.status),
    })),
    counts,
    total,
    tabs: { mine: mineOpen, department: departmentOpen, unassigned: unassignedOpen },
    page: current,
    pageCount,
  };
}
