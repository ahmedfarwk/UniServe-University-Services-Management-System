import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient, RequestStatus } from "@/generated/prisma/client";
import { getStudentDashboard } from "@/features/dashboard/student-dashboard";
import { getCatalogue } from "@/features/services/catalogue";

import {
  makeAdmin,
  makeDepartment,
  makeStaff,
  makeStudent,
  moveRequest,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!hasTestDatabase)("student home and services against PostgreSQL", () => {
  let db: PrismaClient;

  beforeAll(() => {
    db = createTestClient();
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await resetTables(db);
  });

  /** A request taken through the same steps the app uses, created `daysAgo` days ago. */
  async function request(
    studentId: string,
    serviceId: number,
    staffId: string,
    adminId: string,
    { status = "PENDING" as RequestStatus, daysAgo = 0, title = "A request" } = {},
  ) {
    const createdAt = new Date(Date.now() - daysAgo * DAY);
    const r = await db.$transaction(async (tx) => {
      const created = await tx.serviceRequest.create({
        data: { title, description: "Details of the request.", studentId, serviceId, createdAt },
      });
      await tx.requestStatusHistory.create({
        data: {
          requestId: created.id,
          kind: "CREATED",
          newStatus: "PENDING",
          changedById: studentId,
          changedAt: createdAt,
        },
      });
      return created;
    });
    const at = (hours: number) => new Date(createdAt.getTime() + hours * 60 * 60 * 1000);
    if (status !== "PENDING") {
      // The assignee works on it; an admin rejects. Each step is written with its timeline row.
      await moveRequest(db, r.id, { admin: adminId, assignTo: staffId, at: at(1) });
      if (status === "REJECTED") {
        await moveRequest(db, r.id, { admin: adminId, status: "REJECTED", at: at(3) });
      } else {
        await moveRequest(db, r.id, {
          admin: adminId,
          status: "IN_PROGRESS",
          by: staffId,
          at: at(2),
        });
        if (status === "COMPLETED") {
          await moveRequest(db, r.id, {
            admin: adminId,
            status: "COMPLETED",
            by: staffId,
            at: at(5),
          });
        }
      }
    }
    return r;
  }

  async function world() {
    const it = await makeDepartment(db, "IT Services");
    const affairs = await makeDepartment(db, "Student Affairs Office");
    const staff = await makeStaff(db, it.department.id);
    const admin = await makeAdmin(db);
    const me = await makeStudent(db);
    const other = await makeStudent(db);
    return { it, affairs, staff, admin, me, other };
  }

  describe("the services catalogue", () => {
    test("shows active services grouped by category with their department, in name order", async () => {
      const { it, affairs } = await world();
      const catalogue = await getCatalogue(db);
      expect(catalogue.map((c) => [c.name, c.department.name])).toEqual([
        ["IT Services Category", "IT Services"],
        ["Student Affairs Office Category", "Student Affairs Office"],
      ]);
      expect(catalogue[0]?.services.map((s) => [s.id, s.name, s.requiresLocation])).toEqual([
        [it.locationService.id, "IT Services Repair", true],
        [it.service.id, "IT Services Service", false],
      ]);
      expect(catalogue[1]?.services.map((s) => s.id)).toEqual([
        affairs.locationService.id,
        affairs.service.id,
      ]);
    });

    test("inactive services never appear, and a category with none left disappears", async () => {
      const { it, affairs } = await world();
      await db.service.update({ where: { id: it.service.id }, data: { isActive: false } });
      await db.service.updateMany({
        where: { categoryId: affairs.category.id },
        data: { isActive: false },
      });
      const catalogue = await getCatalogue(db);
      expect(catalogue.map((c) => c.id)).toEqual([it.category.id]);
      expect(catalogue[0]?.services.map((s) => s.id)).toEqual([it.locationService.id]);
    });

    test("an empty catalogue is an empty list", async () => {
      expect(await getCatalogue(db)).toEqual([]);
    });
  });

  describe("the student dashboard", () => {
    test("a student with no requests sees zeros, no requests and no notifications", async () => {
      const { me } = await world();
      const dashboard = await getStudentDashboard(db, me.id);
      expect(dashboard).toMatchObject({
        student: { fullName: me.fullName, studentCode: me.studentCode },
        counts: { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, REJECTED: 0 },
        total: 0,
        open: 0,
        recent: [],
        notifications: [],
        unreadCount: 0,
      });
      expect(dashboard.student.memberSince).toEqual(me.createdAt);
    });

    test("counts every status exactly and lists the 5 most recent requests, newest first", async () => {
      const { it, staff, admin, me } = await world();
      const statuses: RequestStatus[] = [
        "PENDING",
        "PENDING",
        "IN_PROGRESS",
        "COMPLETED",
        "COMPLETED",
        "COMPLETED",
        "REJECTED",
      ];
      for (const [i, status] of statuses.entries()) {
        await request(me.id, it.service.id, staff.id, admin.id, {
          status,
          daysAgo: i,
          title: `Request ${i}`,
        });
      }
      const dashboard = await getStudentDashboard(db, me.id);
      expect(dashboard.counts).toEqual({ PENDING: 2, IN_PROGRESS: 1, COMPLETED: 3, REJECTED: 1 });
      expect(dashboard.total).toBe(7);
      expect(dashboard.open).toBe(3);
      expect(dashboard.recent.map((r) => r.title)).toEqual([
        "Request 0",
        "Request 1",
        "Request 2",
        "Request 3",
        "Request 4",
      ]);
      const inProgress = dashboard.recent[2]!;
      expect(inProgress).toMatchObject({
        status: "IN_PROGRESS",
        serviceName: "IT Services Service",
        departmentName: "IT Services",
        path: ["PENDING", "IN_PROGRESS"],
      });
      expect(inProgress.requestNumber).toMatch(/^REQ-\d{4}-\d{6}$/);
      expect(Object.keys(inProgress.dates)).toEqual(["PENDING", "IN_PROGRESS"]);
    });

    test("never shows another student's requests or notifications", async () => {
      const { it, staff, admin, me, other } = await world();
      const mine = await request(me.id, it.service.id, staff.id, admin.id, { title: "Mine" });
      const theirs = await request(other.id, it.service.id, staff.id, admin.id, {
        status: "COMPLETED",
        title: "Theirs",
      });
      await db.notification.create({
        data: { userId: me.id, requestId: mine.id, message: "For me" },
      });
      await db.notification.create({
        data: { userId: other.id, requestId: theirs.id, message: "For them" },
      });

      const dashboard = await getStudentDashboard(db, me.id);
      expect(dashboard.recent.map((r) => r.title)).toEqual(["Mine"]);
      expect(dashboard.total).toBe(1);
      expect(dashboard.counts.COMPLETED).toBe(0);
      expect(dashboard.notifications.map((n) => n.message)).toEqual(["For me"]);
      expect(dashboard.unreadCount).toBe(1);
      expect(JSON.stringify(dashboard)).not.toContain("Theirs");
      expect(JSON.stringify(dashboard)).not.toContain("For them");
    });

    test("an update attached to another student's request is never shown or counted", async () => {
      const { it, staff, admin, me, other } = await world();
      const theirs = await request(other.id, it.service.id, staff.id, admin.id, {
        title: "Theirs",
      });
      await db.notification.create({
        data: { userId: me.id, requestId: theirs.id, message: "Misfiled update" },
      });
      const dashboard = await getStudentDashboard(db, me.id);
      expect(dashboard.notifications).toEqual([]);
      expect(dashboard.unreadCount).toBe(0);
      expect(JSON.stringify(dashboard)).not.toContain(theirs.requestNumber);
    });

    test("counts unread notifications exactly and lists the 5 newest with their request number", async () => {
      const { it, staff, admin, me } = await world();
      const r = await request(me.id, it.service.id, staff.id, admin.id);
      for (let i = 0; i < 7; i += 1) {
        await db.notification.create({
          data: {
            userId: me.id,
            requestId: r.id,
            message: `Update ${i}`,
            isRead: i >= 3,
            createdAt: new Date(Date.now() - i * DAY),
          },
        });
      }
      const dashboard = await getStudentDashboard(db, me.id);
      expect(dashboard.unreadCount).toBe(3);
      expect(dashboard.notifications.map((n) => [n.message, n.isRead])).toEqual([
        ["Update 0", false],
        ["Update 1", false],
        ["Update 2", false],
        ["Update 3", true],
        ["Update 4", true],
      ]);
      expect(dashboard.notifications[0]?.requestNumber).toBe(r.requestNumber);
    });

    test("requests for a service that was later deactivated still show and count", async () => {
      const { it, staff, admin, me } = await world();
      await request(me.id, it.service.id, staff.id, admin.id, { title: "Before the pause" });
      await db.service.update({ where: { id: it.service.id }, data: { isActive: false } });
      const dashboard = await getStudentDashboard(db, me.id);
      expect(dashboard.recent.map((r) => r.title)).toEqual(["Before the pause"]);
    });
  });
});
