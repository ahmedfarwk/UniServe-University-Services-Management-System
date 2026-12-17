import type { Prisma, PrismaClient, RequestStatus } from "@/generated/prisma/client";

import { containsText } from "@/lib/search";
import { routeFromHistory } from "@/features/dashboard/student-dashboard";

import type { RequestListParams } from "./my-requests-params";

export const PAGE_SIZE = 20;

export type MyRequestRow = {
  requestNumber: string;
  title: string;
  status: RequestStatus;
  serviceName: string;
  departmentName: string;
  location: string | null;
  createdAt: Date;
  updatedAt: Date;
  path: RequestStatus[];
  dates: Partial<Record<RequestStatus, string>>;
};

export type MyRequestsPage = {
  rows: MyRequestRow[];
  /** Matches for the search, by status (the status filter doesn't change these). */
  counts: Record<RequestStatus, number>;
  /** Matches for the search and status together. */
  total: number;
  /** All of the student's requests, whatever the filters. */
  everything: number;
  page: number;
  pageCount: number;
};

const ORDER: Record<RequestListParams["sort"], Prisma.ServiceRequestOrderByWithRelationInput[]> = {
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  oldest: [{ createdAt: "asc" }, { id: "asc" }],
  updated: [{ updatedAt: "desc" }, { id: "desc" }],
};

/**
 * My Requests (US-05): the signed-in student's own Requests only, searched by Request Number,
 * title or Service, filtered by status, sorted and paged. The student's id comes from the
 * session; nothing on the page can widen the query.
 */
export async function listMyRequests(
  db: PrismaClient,
  studentId: string,
  { query, status, sort, page }: RequestListParams,
): Promise<MyRequestsPage> {
  const search: Prisma.ServiceRequestWhereInput = query
    ? {
        OR: [
          { requestNumber: containsText(query) },
          { title: containsText(query) },
          { service: { name: containsText(query) } },
        ],
      }
    : {};
  const matching: Prisma.ServiceRequestWhereInput = { studentId, ...search };
  const shown: Prisma.ServiceRequestWhereInput = status ? { ...matching, status } : matching;

  const [grouped, total, everything] = await Promise.all([
    db.serviceRequest.groupBy({ by: ["status"], where: matching, _count: { _all: true } }),
    db.serviceRequest.count({ where: shown }),
    db.serviceRequest.count({ where: { studentId } }),
  ]);
  const counts: Record<RequestStatus, number> = {
    PENDING: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
    REJECTED: 0,
  };
  for (const row of grouped) counts[row.status] = row._count._all;

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const rows = await db.serviceRequest.findMany({
    where: shown,
    orderBy: ORDER[sort],
    skip: (current - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      requestNumber: true,
      title: true,
      status: true,
      location: true,
      createdAt: true,
      updatedAt: true,
      service: {
        select: { name: true, category: { select: { department: { select: { name: true } } } } },
      },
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
      departmentName: r.service.category.department.name,
      location: r.location,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      ...routeFromHistory(r.createdAt, r.history, r.status),
    })),
    counts,
    total,
    everything,
    page: current,
    pageCount,
  };
}
