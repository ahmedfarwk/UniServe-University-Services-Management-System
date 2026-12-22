/**
 * Prints, as JSON, what the test database holds for the admin specs: system-wide figures
 * counted straight from the tables (never through the app's own dashboard code), and one
 * project's Admin Desk with its staff, requests, timelines, notifications and audit events.
 * Run through tsx: `npx tsx tests/e2e/admin-facts.ts <project>`.
 */
import { config } from "dotenv";

import { createPrismaClient } from "@/lib/db";

import { testDatabaseUrl } from "../support/test-database-url";
import { accountsFor } from "./accounts";

const DAY = 24 * 60 * 60 * 1000;

async function main() {
  config({ quiet: true });
  const url = testDatabaseUrl();
  const project = process.argv[2];
  if (!url || !project) throw new Error("Needs DATABASE_URL_TEST and a project name.");
  const o = accountsFor(project).oversight;
  const db = createPrismaClient(url);
  try {
    const since = new Date(Date.now() - 30 * DAY);
    const open = { status: { in: ["PENDING" as const, "IN_PROGRESS" as const] } };
    const [pending, inProgress, completed30, rejected30, unassigned, total, users] =
      await Promise.all([
        db.serviceRequest.count({ where: { status: "PENDING" } }),
        db.serviceRequest.count({ where: { status: "IN_PROGRESS" } }),
        db.requestStatusHistory.count({
          where: { kind: "STATUS_CHANGED", newStatus: "COMPLETED", changedAt: { gte: since } },
        }),
        db.requestStatusHistory.count({
          where: { kind: "STATUS_CHANGED", newStatus: "REJECTED", changedAt: { gte: since } },
        }),
        db.serviceRequest.count({ where: { ...open, assignedStaffId: null } }),
        db.serviceRequest.count(),
        db.user.findMany({ select: { role: true, isActive: true } }),
      ]);

    const department = await db.department.findUniqueOrThrow({ where: { name: o.desk } });
    const staff = await db.user.findMany({
      where: { departmentId: department.id },
      orderBy: { fullName: "asc" },
      select: { id: true, username: true, fullName: true, isActive: true },
    });
    const requests = await db.serviceRequest.findMany({
      where: { service: { category: { departmentId: department.id } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        requestNumber: true,
        title: true,
        status: true,
        assignedStaff: { select: { username: true, fullName: true } },
        student: { select: { fullName: true } },
        comments: {
          orderBy: { id: "asc" },
          select: { content: true, author: { select: { role: true } } },
        },
        history: {
          orderBy: { id: "asc" },
          select: {
            kind: true,
            oldStatus: true,
            newStatus: true,
            assignedTo: { select: { username: true } },
            changedBy: { select: { role: true } },
          },
        },
        notifications: {
          orderBy: { id: "asc" },
          select: { message: true, user: { select: { username: true, studentCode: true } } },
        },
      },
    });
    const audit = await db.auditEvent.findMany({
      where: { action: { in: ["REQUEST_ASSIGNED", "REQUEST_STATUS_CHANGED"] } },
      orderBy: { id: "asc" },
      select: { action: true, detail: true, actorId: true },
    });
    const actors = await db.user.findMany({
      where: { id: { in: audit.flatMap((e) => (e.actorId ? [e.actorId] : [])) } },
      select: { id: true, role: true },
    });
    const roleOf = new Map(actors.map((a) => [a.id, a.role]));
    const numbers = new Set(requests.map((r) => r.requestNumber));

    console.log(
      JSON.stringify({
        figures: {
          PENDING: pending,
          IN_PROGRESS: inProgress,
          COMPLETED: completed30,
          REJECTED: rejected30,
          unassigned,
          total,
          users: {
            total: users.length,
            students: users.filter((u) => u.role === "STUDENT" && u.isActive).length,
            staff: users.filter((u) => u.role === "STAFF" && u.isActive).length,
            admins: users.filter((u) => u.role === "ADMIN" && u.isActive).length,
            inactive: users.filter((u) => !u.isActive).length,
          },
        },
        desk: {
          id: department.id,
          name: department.name,
          staff,
          requests: requests.map((r) => ({
            requestNumber: r.requestNumber,
            title: r.title,
            status: r.status,
            assignee: r.assignedStaff,
            student: r.student.fullName,
            comments: r.comments.map((c) => ({ content: c.content, by: c.author.role })),
            history: r.history.map((h) => ({
              kind: h.kind,
              from: h.oldStatus,
              to: h.newStatus,
              assignedTo: h.assignedTo?.username ?? null,
              by: h.changedBy.role,
            })),
            notifications: r.notifications.map((n) => ({
              message: n.message,
              to: n.user.username ?? n.user.studentCode,
            })),
          })),
        },
        // Audit events about this desk's requests; detail starts with the request number.
        audit: audit
          .filter((e) => numbers.has(e.detail?.split(" ")[0] ?? ""))
          .map((e) => ({
            action: e.action,
            detail: e.detail,
            by: (e.actorId && roleOf.get(e.actorId)) ?? null,
          })),
      }),
    );
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
