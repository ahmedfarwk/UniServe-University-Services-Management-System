import type { Prisma, PrismaClient, RequestStatus } from "@/generated/prisma/client";
import { routeFromHistory } from "@/features/dashboard/student-dashboard";
import { OPEN_STATUSES } from "@/features/queue/queue-params";
import { can } from "@/lib/authz/capabilities";
import type { Actor } from "@/lib/authz/request-rules";
import { visibleRequests } from "@/lib/authz/scope";
import { containsText } from "@/lib/search";

import { CLOSED_RECENTLY_DAYS, type AdminRequestParams } from "./requests-params";

export const ALL_REQUESTS_PAGE_SIZE = 20;

export type AdminRequestRow = {
  requestNumber: string;
  title: string;
  status: RequestStatus;
  serviceName: string;
  categoryName: string;
  departmentName: string;
  createdAt: Date;
  updatedAt: Date;
  /** Who sent it: a name and student code, never an account id. */
  student: { fullName: string; studentCode: string | null };
  /** Only a name; null while nobody is assigned. */
  assignee: { fullName: string } | null;
  path: RequestStatus[];
  dates: Partial<Record<RequestStatus, string>>;
};

export type AdminRequestPage = {
  rows: AdminRequestRow[];
  /** Matches for everything but the status filter, by status. */
  counts: Record<RequestStatus, number>;
  total: number;
  page: number;
  pageCount: number;
  /** For the filters: every Department and Service Category, by name. */
  departments: { id: number; name: string }[];
  categories: { id: number; name: string; departmentId: number }[];
  /** The one service the list is limited to (?service), or null. */
  service: { id: number; name: string } | null;
};

const ORDER: Record<AdminRequestParams["sort"], Prisma.ServiceRequestOrderByWithRelationInput[]> = {
  oldest: [{ createdAt: "asc" }, { id: "asc" }],
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  updated: [{ updatedAt: "desc" }, { id: "desc" }],
};

const EMPTY_COUNTS: Record<RequestStatus, number> = {
  PENDING: 0,
  IN_PROGRESS: 0,
  COMPLETED: 0,
  REJECTED: 0,
};

/**
 * All Requests across every Department (US-13, design §8.1), for an Admin: search, filters
 * by status, Department, Service Category and assignment, three sorts and pages of twenty.
 * Anyone else gets an empty page; the scope is the same one the request page uses.
 */
export async function listAllRequests(
  db: PrismaClient,
  actor: Actor,
  {
    query,
    status,
    departmentId,
    categoryId,
    serviceId,
    assignment,
    sort,
    closedRecently,
    page,
  }: AdminRequestParams,
  now: Date = new Date(),
): Promise<AdminRequestPage> {
  const empty: AdminRequestPage = {
    rows: [],
    counts: { ...EMPTY_COUNTS },
    total: 0,
    page: 1,
    pageCount: 1,
    departments: [],
    categories: [],
    service: null,
  };
  if (!can(actor.role, "viewAllRequests")) return empty;

  const where: Prisma.ServiceRequestWhereInput[] = [visibleRequests(actor)];
  if (departmentId) where.push({ service: { category: { departmentId } } });
  if (categoryId) where.push({ service: { categoryId } });
  if (serviceId) where.push({ serviceId });
  if (assignment === "unassigned") where.push({ assignedStaffId: null });
  if (assignment === "assigned") where.push({ assignedStaffId: { not: null } });
  if (closedRecently) {
    // Counted the way the dashboard counts: by the timeline's closing row.
    where.push({
      history: {
        some: {
          kind: "STATUS_CHANGED",
          newStatus: { in: ["COMPLETED", "REJECTED"] },
          changedAt: { gte: new Date(now.getTime() - CLOSED_RECENTLY_DAYS * 24 * 60 * 60 * 1000) },
        },
      },
    });
  }
  if (query) {
    where.push({
      OR: [
        { requestNumber: containsText(query) },
        { title: containsText(query) },
        { service: { name: containsText(query) } },
        { student: { fullName: containsText(query) } },
        { student: { studentCode: containsText(query) } },
        { assignedStaff: { fullName: containsText(query) } },
      ],
    });
  }
  const matching: Prisma.ServiceRequestWhereInput = { AND: where };
  const statusFilter: Prisma.ServiceRequestWhereInput =
    status === "all" ? {} : status === "open" ? { status: { in: OPEN_STATUSES } } : { status };
  const shown: Prisma.ServiceRequestWhereInput = { AND: [matching, statusFilter] };

  const [grouped, total, departments, categories, service] = await Promise.all([
    db.serviceRequest.groupBy({ by: ["status"], where: matching, _count: { _all: true } }),
    db.serviceRequest.count({ where: shown }),
    db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.serviceCategory.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, departmentId: true },
    }),
    serviceId
      ? db.service.findUnique({ where: { id: serviceId }, select: { id: true, name: true } })
      : null,
  ]);
  const counts = { ...EMPTY_COUNTS };
  for (const row of grouped) counts[row.status] = row._count._all;

  const pageCount = Math.max(1, Math.ceil(total / ALL_REQUESTS_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const rows = await db.serviceRequest.findMany({
    where: shown,
    orderBy: ORDER[sort],
    skip: (current - 1) * ALL_REQUESTS_PAGE_SIZE,
    take: ALL_REQUESTS_PAGE_SIZE,
    select: {
      requestNumber: true,
      title: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      service: {
        select: {
          name: true,
          category: { select: { name: true, department: { select: { name: true } } } },
        },
      },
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
      categoryName: r.service.category.name,
      departmentName: r.service.category.department.name,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      student: r.student,
      assignee: r.assignedStaff ? { fullName: r.assignedStaff.fullName } : null,
      ...routeFromHistory(r.createdAt, r.history, r.status),
    })),
    counts,
    total,
    page: current,
    pageCount,
    departments,
    categories,
    service,
  };
}
