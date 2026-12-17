import type { HistoryKind, PrismaClient, RequestStatus } from "@/generated/prisma/client";
import { ownNotifications } from "@/lib/authz/scope";
import { UNIVERSITY_TIME_ZONE } from "@/lib/format";

export type DashboardRequest = {
  requestNumber: string;
  title: string;
  status: RequestStatus;
  serviceName: string;
  departmentName: string;
  createdAt: Date;
  updatedAt: Date;
  /** The statuses passed through, in order, and when each was reached (ISO strings). */
  path: RequestStatus[];
  dates: Partial<Record<RequestStatus, string>>;
};

export type DashboardNotification = {
  id: number;
  message: string;
  requestNumber: string;
  isRead: boolean;
  createdAt: Date;
};

export type StudentDashboard = {
  student: { fullName: string; studentCode: string; memberSince: Date };
  counts: Record<RequestStatus, number>;
  total: number;
  /** Pending plus In progress. */
  open: number;
  recent: DashboardRequest[];
  notifications: DashboardNotification[];
  unreadCount: number;
  /** When these figures were read, for "Today" and "2 days ago". */
  asOf: Date;
};

export const RECENT_REQUESTS = 5;
export const RECENT_NOTIFICATIONS = 5;

/**
 * Everything on the Student Home page (design §8), for one student only. Every query is
 * scoped by the signed-in student's id, which comes from the session, never from the page.
 */
export async function getStudentDashboard(
  db: PrismaClient,
  studentId: string,
): Promise<StudentDashboard> {
  // The same scope as the navigation count and the Notifications page (lib/authz/scope.ts):
  // addressed to this student and about their own request, so the three always agree.
  const ownUpdates = ownNotifications({ id: studentId, role: "STUDENT", departmentId: null });
  const [student, grouped, recent, notifications, unreadCount] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: studentId },
      select: { fullName: true, studentCode: true, createdAt: true },
    }),
    db.serviceRequest.groupBy({
      by: ["status"],
      where: { studentId },
      _count: { _all: true },
    }),
    db.serviceRequest.findMany({
      where: { studentId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: RECENT_REQUESTS,
      select: {
        requestNumber: true,
        title: true,
        status: true,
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
    }),
    db.notification.findMany({
      where: ownUpdates,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: RECENT_NOTIFICATIONS,
      select: {
        id: true,
        message: true,
        isRead: true,
        createdAt: true,
        request: { select: { requestNumber: true } },
      },
    }),
    db.notification.count({ where: { ...ownUpdates, isRead: false } }),
  ]);

  const counts: Record<RequestStatus, number> = {
    PENDING: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
    REJECTED: 0,
  };
  for (const row of grouped) counts[row.status] = row._count._all;
  const total = counts.PENDING + counts.IN_PROGRESS + counts.COMPLETED + counts.REJECTED;

  return {
    student: {
      fullName: student.fullName,
      studentCode: student.studentCode ?? "",
      memberSince: student.createdAt,
    },
    counts,
    total,
    open: counts.PENDING + counts.IN_PROGRESS,
    recent: recent.map((r) => ({
      requestNumber: r.requestNumber,
      title: r.title,
      status: r.status,
      serviceName: r.service.name,
      departmentName: r.service.category.department.name,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      ...routeFromHistory(r.createdAt, r.history, r.status),
    })),
    notifications: notifications.map((n) => ({
      id: n.id,
      message: n.message,
      isRead: n.isRead,
      createdAt: n.createdAt,
      requestNumber: n.request.requestNumber,
    })),
    unreadCount,
    asOf: new Date(),
  };
}

/** The statuses a Request has passed through, with dates, for its route track. */
export function routeFromHistory(
  createdAt: Date,
  history: { kind: HistoryKind; newStatus: RequestStatus | null; changedAt: Date }[],
  current: RequestStatus,
): { path: RequestStatus[]; dates: Partial<Record<RequestStatus, string>> } {
  const path: RequestStatus[] = ["PENDING"];
  const dates: Partial<Record<RequestStatus, string>> = { PENDING: createdAt.toISOString() };
  for (const row of history) {
    if (row.kind !== "STATUS_CHANGED" || !row.newStatus || path.includes(row.newStatus)) continue;
    path.push(row.newStatus);
    dates[row.newStatus] = row.changedAt.toISOString();
  }
  if (!path.includes(current)) path.push(current);
  return { path, dates };
}

const hourFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "numeric",
  hourCycle: "h23",
  timeZone: UNIVERSITY_TIME_ZONE,
});

/** "Good morning" before noon, "Good afternoon" until 5 pm, then "Good evening" (Cairo time). */
export function greetingFor(now: Date): string {
  const hour = Number(hourFormat.format(now));
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}
