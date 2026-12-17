/**
 * Prints, as JSON, what the test database holds for one staff member: their department's
 * requests (with who has each) and their notifications, so the B6 specs compare the queue
 * with the database itself. Run through tsx: `npx tsx tests/e2e/staff-facts.ts <username>`.
 */
import { config } from "dotenv";

import { createPrismaClient } from "@/lib/db";

import { testDatabaseUrl } from "../support/test-database-url";

async function main() {
  config({ quiet: true });
  const url = testDatabaseUrl();
  const username = process.argv[2];
  if (!url || !username) throw new Error("Needs DATABASE_URL_TEST and a username.");
  const db = createPrismaClient(url);
  try {
    const staff = await db.user.findUniqueOrThrow({
      where: { username },
      select: {
        id: true,
        fullName: true,
        departmentId: true,
        department: { select: { name: true } },
      },
    });
    const requests = await db.serviceRequest.findMany({
      where: { service: { category: { departmentId: staff.departmentId ?? -1 } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        requestNumber: true,
        title: true,
        status: true,
        rejectionReason: true,
        assignedStaffId: true,
        assignedStaff: { select: { fullName: true } },
        student: { select: { fullName: true, studentCode: true } },
        comments: { orderBy: { id: "asc" }, select: { content: true, authorId: true } },
        history: {
          orderBy: { id: "asc" },
          select: { kind: true, oldStatus: true, newStatus: true, changedById: true, note: true },
        },
        notifications: { select: { userId: true, message: true } },
      },
    });
    const notifications = await db.notification.findMany({
      where: { userId: staff.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { message: true, isRead: true, request: { select: { requestNumber: true } } },
    });
    const audit = await db.auditEvent.findMany({
      where: { actorId: staff.id, action: "REQUEST_STATUS_CHANGED" },
      select: { detail: true },
    });
    console.log(
      JSON.stringify({
        fullName: staff.fullName,
        department: staff.department?.name ?? null,
        requests: requests.map((r) => ({
          requestNumber: r.requestNumber,
          title: r.title,
          status: r.status,
          rejectionReason: r.rejectionReason,
          mine: r.assignedStaffId === staff.id,
          assignee: r.assignedStaff?.fullName ?? null,
          student: r.student,
          comments: r.comments.map((c) => ({ content: c.content, byMe: c.authorId === staff.id })),
          statusChanges: r.history
            .filter((h) => h.kind === "STATUS_CHANGED")
            .map((h) => ({
              from: h.oldStatus,
              to: h.newStatus,
              byMe: h.changedById === staff.id,
              note: h.note,
            })),
          // What the student was told about this request (never the staff member's own).
          toStudent: r.notifications.filter((n) => n.userId !== staff.id).map((n) => n.message),
        })),
        unread: notifications.filter((n) => !n.isRead).length,
        notifications: notifications.map((n) => ({
          message: n.message,
          isRead: n.isRead,
          requestNumber: n.request.requestNumber,
        })),
        audit: audit.map((a) => a.detail),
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
