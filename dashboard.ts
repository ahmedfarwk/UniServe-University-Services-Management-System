import type { PrismaClient, RequestStatus } from "@/generated/prisma/client";
import { can } from "@/lib/authz/capabilities";
import type { Actor } from "@/lib/authz/request-rules";

import { CLOSED_RECENTLY_DAYS } from "./requests-params";

const DAY = 24 * 60 * 60 * 1000;
const WEEKS = 8;
/** How far back "typical time to complete" looks. */
const TYPICAL_DAYS = 90;

export type DepartmentFigures = {
  id: number;
  name: string;
  pending: number;
  inProgress: number;
  /** Open, with nobody assigned: waiting for an admin. */
  unassigned: number;
  /** When the oldest open request was sent (ISO), or null with nothing open. */
  oldestWaitingSince: string | null;
  completed30d: number;
  /** Median days from sending to completion, over requests completed in the last 90 days. */
  medianDaysToComplete: number | null;
  activeStaff: number;
};

export type CategoryFigures = {
  id: number;
  name: string;
  departmentName: string;
  pending: number;
  inProgress: number;
  open: number;
  completed: number;
  rejected: number;
  total: number;
};

export type WeekPoint = { label: string; submitted: number; completed: number };

export type AdminDashboard = {
  asOf: string;
  users: { students: number; staff: number; admins: number; inactive: number; total: number };
  requests: Record<RequestStatus, number> & { total: number; unassigned: number };
  closed30d: { COMPLETED: number; REJECTED: number };
  departments: DepartmentFigures[];
  categories: CategoryFigures[];
  weekly: WeekPoint[];
  /** Open requests nobody is assigned to, oldest first (at most five). */
  waitingLongest: {
    requestNumber: string;
    title: string;
    departmentName: string;
    createdAt: string;
  }[];
};

/** Monday 00:00 UTC of the week holding `at`. */
function weekStart(at: Date): Date {
  const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}
const WEEK_LABEL = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/**
 * System-wide figures for the admin dashboard (US-11, design §8.1), all read from PostgreSQL
 * at once: users, requests by status, a row per Department, a row per Service Category, eight
 * weeks of flow and the requests waiting longest for an assignee. Null for anyone but an Admin.
 */
export async function getAdminDashboard(
  db: PrismaClient,
  actor: Actor,
  now: Date = new Date(),
): Promise<AdminDashboard | null> {
  if (!can(actor.role, "viewDashboard")) return null;
  const since30 = new Date(now.getTime() - CLOSED_RECENTLY_DAYS * DAY);
  const sinceTypical = new Date(now.getTime() - TYPICAL_DAYS * DAY);
  const firstWeek = new Date(weekStart(now).getTime() - (WEEKS - 1) * 7 * DAY);
  // The end of the current week: rows dated later (a clock ahead, a request sent after `now`)
  // belong to no week shown.
  const weekEnd = new Date(weekStart(now).getTime() + 7 * DAY);

  const [
    users,
    departments,
    open,
    closed,
    completedRecently,
    typical,
    staff,
    categories,
    byCategory,
    submitted,
    completedWeekly,
    waiting,
  ] = await Promise.all([
    db.user.groupBy({ by: ["role", "isActive"], _count: { _all: true } }),
    db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    // Open requests by department, status and whether anyone has them.
    db.$queryRaw<
      { id: number; status: RequestStatus; unassigned: boolean; n: number; oldest: Date }[]
    >`SELECT c."departmentId" AS id, r."status", (r."assignedStaffId" IS NULL) AS unassigned,
             count(*)::int AS n, min(r."createdAt") AS oldest
      FROM "ServiceRequest" r
      JOIN "Service" s ON s."id" = r."serviceId"
      JOIN "ServiceCategory" c ON c."id" = s."categoryId"
      WHERE r."status" IN ('PENDING', 'IN_PROGRESS')
      GROUP BY 1, 2, 3`,
    db.serviceRequest.groupBy({ by: ["status"], _count: { _all: true } }),
    // Closed in the last 30 days, by department and status: when the timeline says so.
    db.$queryRaw<{ id: number; status: RequestStatus; n: number }[]>`
      SELECT c."departmentId" AS id, h."newStatus" AS status, count(*)::int AS n
      FROM "RequestStatusHistory" h
      JOIN "ServiceRequest" r ON r."id" = h."requestId"
      JOIN "Service" s ON s."id" = r."serviceId"
      JOIN "ServiceCategory" c ON c."id" = s."categoryId"
      WHERE h."kind" = 'STATUS_CHANGED' AND h."newStatus" IN ('COMPLETED', 'REJECTED')
        AND h."changedAt" >= ${since30}
      GROUP BY 1, 2`,
    db.$queryRaw<{ id: number; days: number }[]>`
      SELECT c."departmentId" AS id,
             percentile_cont(0.5) WITHIN GROUP (
               ORDER BY EXTRACT(EPOCH FROM (h."changedAt" - r."createdAt")) / 86400
             )::float8 AS days
      FROM "RequestStatusHistory" h
      JOIN "ServiceRequest" r ON r."id" = h."requestId"
      JOIN "Service" s ON s."id" = r."serviceId"
      JOIN "ServiceCategory" c ON c."id" = s."categoryId"
      WHERE h."kind" = 'STATUS_CHANGED' AND h."newStatus" = 'COMPLETED'
        AND h."changedAt" >= ${sinceTypical}
      GROUP BY 1`,
    db.user.groupBy({
      by: ["departmentId"],
      where: { role: "STAFF", isActive: true },
      _count: { _all: true },
    }),
    db.serviceCategory.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, department: { select: { name: true } } },
    }),
    db.$queryRaw<{ id: number; status: RequestStatus; n: number }[]>`
      SELECT s."categoryId" AS id, r."status", count(*)::int AS n
      FROM "ServiceRequest" r JOIN "Service" s ON s."id" = r."serviceId"
      GROUP BY 1, 2`,
    db.serviceRequest.findMany({
      where: { createdAt: { gte: firstWeek, lt: weekEnd } },
      select: { createdAt: true },
    }),
    db.requestStatusHistory.findMany({
      where: {
        kind: "STATUS_CHANGED",
        newStatus: "COMPLETED",
        changedAt: { gte: firstWeek, lt: weekEnd },
      },
      select: { changedAt: true },
    }),
    db.serviceRequest.findMany({
      where: { status: { in: ["PENDING", "IN_PROGRESS"] }, assignedStaffId: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 5,
      select: {
        requestNumber: true,
        title: true,
        createdAt: true,
        service: { select: { category: { select: { department: { select: { name: true } } } } } },
      },
    }),
  ]);

  const count = (role: "STUDENT" | "STAFF" | "ADMIN") =>
    users.filter((u) => u.role === role && u.isActive).reduce((n, u) => n + u._count._all, 0);
  const byStatus = (status: RequestStatus) =>
    closed.find((c) => c.status === status)?._count._all ?? 0;

  const departmentRows = departments.map((d): DepartmentFigures => {
    const mine = open.filter((o) => o.id === d.id);
    const sum = (pick: (o: (typeof mine)[number]) => boolean) =>
      mine.filter(pick).reduce((n, o) => n + o.n, 0);
    const oldest = mine.reduce<Date | null>(
      (min, o) => (min === null || o.oldest < min ? o.oldest : min),
      null,
    );
    const median = typical.find((t) => t.id === d.id)?.days;
    return {
      id: d.id,
      name: d.name,
      pending: sum((o) => o.status === "PENDING"),
      inProgress: sum((o) => o.status === "IN_PROGRESS"),
      unassigned: sum((o) => o.unassigned),
      oldestWaitingSince: oldest ? oldest.toISOString() : null,
      completed30d:
        completedRecently.find((c) => c.id === d.id && c.status === "COMPLETED")?.n ?? 0,
      medianDaysToComplete: median === undefined ? null : Math.round(median * 10) / 10,
      activeStaff: staff.find((s) => s.departmentId === d.id)?._count._all ?? 0,
    };
  });

  const weeks = Array.from(
    { length: WEEKS },
    (_, i) => new Date(firstWeek.getTime() + i * 7 * DAY),
  );
  const weekOf = (at: Date) =>
    Math.floor((weekStart(at).getTime() - firstWeek.getTime()) / (7 * DAY));
  const weekly = weeks.map((start) => ({
    label: WEEK_LABEL.format(start),
    submitted: 0,
    completed: 0,
  }));
  for (const r of submitted) weekly[weekOf(r.createdAt)]!.submitted += 1;
  for (const h of completedWeekly) weekly[weekOf(h.changedAt)]!.completed += 1;

  return {
    asOf: now.toISOString(),
    users: {
      students: count("STUDENT"),
      staff: count("STAFF"),
      admins: count("ADMIN"),
      inactive: users.filter((u) => !u.isActive).reduce((n, u) => n + u._count._all, 0),
      total: users.reduce((n, u) => n + u._count._all, 0),
    },
    requests: {
      total: closed.reduce((n, c) => n + c._count._all, 0),
      PENDING: byStatus("PENDING"),
      IN_PROGRESS: byStatus("IN_PROGRESS"),
      COMPLETED: byStatus("COMPLETED"),
      REJECTED: byStatus("REJECTED"),
      unassigned: open.filter((o) => o.unassigned).reduce((n, o) => n + o.n, 0),
    },
    closed30d: {
      COMPLETED: completedRecently
        .filter((c) => c.status === "COMPLETED")
        .reduce((n, c) => n + c.n, 0),
      REJECTED: completedRecently
        .filter((c) => c.status === "REJECTED")
        .reduce((n, c) => n + c.n, 0),
    },
    departments: departmentRows,
    categories: categories.map((c) => {
      const rows = byCategory.filter((b) => b.id === c.id);
      const of = (...statuses: RequestStatus[]) =>
        rows.filter((b) => statuses.includes(b.status)).reduce((n, b) => n + b.n, 0);
      return {
        id: c.id,
        name: c.name,
        departmentName: c.department.name,
        pending: of("PENDING"),
        inProgress: of("IN_PROGRESS"),
        open: of("PENDING", "IN_PROGRESS"),
        completed: of("COMPLETED"),
        rejected: of("REJECTED"),
        total: rows.reduce((n, b) => n + b.n, 0),
      };
    }),
    weekly,
    waitingLongest: waiting.map((w) => ({
      requestNumber: w.requestNumber,
      title: w.title,
      departmentName: w.service.category.department.name,
      createdAt: w.createdAt.toISOString(),
    })),
  };
}
