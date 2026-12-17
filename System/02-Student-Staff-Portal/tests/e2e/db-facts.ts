/**
 * Prints, as JSON, what the test database holds for one student and for the catalogue, so the
 * end-to-end specs can compare each page with the database itself. Run through tsx (the
 * generated Prisma client is ES-module code): `npx tsx tests/e2e/db-facts.ts <student code>`.
 */
import { config } from "dotenv";

import { createPrismaClient } from "@/lib/db";

import { testDatabaseUrl } from "../support/test-database-url";

async function main() {
  config({ quiet: true });
  const url = testDatabaseUrl();
  const code = process.argv[2];
  if (!url || !code) throw new Error("Needs DATABASE_URL_TEST and a student code.");
  const db = createPrismaClient(url);
  try {
    const student = await db.user.findUniqueOrThrow({ where: { studentCode: code } });
    const requests = await db.serviceRequest.findMany({
      where: { studentId: student.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        requestNumber: true,
        title: true,
        description: true,
        status: true,
        location: true,
        assignedStaffId: true,
        service: {
          select: { name: true, category: { select: { department: { select: { name: true } } } } },
        },
        history: { select: { kind: true, oldStatus: true, newStatus: true, changedById: true } },
        notifications: { select: { id: true, userId: true } },
        comments: {
          orderBy: { id: "asc" },
          select: { content: true, authorId: true },
        },
        rejectionReason: true,
        assignedStaff: { select: { fullName: true } },
      },
    });
    const notifications = await db.notification.findMany({
      where: { userId: student.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, message: true, isRead: true },
    });
    const services = await db.service.findMany({
      select: { id: true, name: true, isActive: true, category: { select: { name: true } } },
    });
    const counts = { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, REJECTED: 0 };
    for (const r of requests) counts[r.status] += 1;
    console.log(
      JSON.stringify({
        fullName: student.fullName,
        studentCode: student.studentCode,
        counts,
        total: requests.length,
        recent: requests.slice(0, 5).map((r) => ({
          requestNumber: r.requestNumber,
          title: r.title,
          status: r.status,
        })),
        requests: requests.map((r) => ({
          requestNumber: r.requestNumber,
          title: r.title,
          description: r.description,
          status: r.status,
          location: r.location,
          assigned: r.assignedStaffId !== null,
          service: r.service.name,
          department: r.service.category.department.name,
          history: r.history.map((h) => ({
            kind: h.kind,
            oldStatus: h.oldStatus,
            newStatus: h.newStatus,
            byStudent: h.changedById === student.id,
          })),
          notifications: r.notifications.length,
          // Notifications about this request sent to someone else (the assigned staff member).
          notifiedOthers: r.notifications.filter((n) => n.userId !== student.id).length,
          comments: r.comments.map((c) => ({
            content: c.content,
            byStudent: c.authorId === student.id,
          })),
          rejectionReason: r.rejectionReason,
          assignee: r.assignedStaff?.fullName ?? null,
        })),
        unread: notifications.filter((n) => !n.isRead).length,
        notifications: notifications.map((n) => n.message),
        notificationList: notifications,
        activeServices: services.filter((s) => s.isActive).map((s) => s.name),
        inactiveServices: services.filter((s) => !s.isActive).map((s) => s.name),
        serviceIds: Object.fromEntries(services.map((s) => [s.name, s.id])),
        activeCategories: [
          ...new Set(services.filter((s) => s.isActive).map((s) => s.category.name)),
        ],
      }),
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message.trim().split("\n").at(-1) : String(error));
  process.exit(1);
});
