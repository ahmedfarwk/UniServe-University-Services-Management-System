import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { getAdminDashboard } from "@/features/admin/dashboard";
import { listAllRequests } from "@/features/admin/all-requests";
import { parseAdminRequestParams } from "@/features/admin/requests-params";

import {
  actorOf,
  insertRequest,
  makeAdmin,
  makeDepartment,
  makeStaff,
  makeStudent,
  moveRequest,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const DAY = 24 * 60 * 60 * 1000;

/**
 * The admin dashboard and All requests (US-11, US-13), checked against rows written here: every
 * figure on the page must be what PostgreSQL holds, never an estimate.
 */
describe.skipIf(!hasTestDatabase)("admin oversight against PostgreSQL", () => {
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

  async function world() {
    const now = new Date();
    const ago = (days: number) => new Date(now.getTime() - days * DAY);
    const it = await makeDepartment(db, "IT Services");
    const labs = await db.serviceCategory.create({
      data: { name: "IT Labs", departmentId: it.department.id },
    });
    const labService = await db.service.create({
      data: { name: "Lab booking", description: "Book a lab.", categoryId: labs.id },
    });
    const facilities = await makeDepartment(db, "Facilities");
    const library = await makeDepartment(db, "Library");
    const mariam = await makeStudent(db);
    await db.user.update({ where: { id: mariam.id }, data: { fullName: "Mariam Adel" } });
    const omar = await makeStudent(db);
    const gone = await makeStudent(db);
    await db.user.update({ where: { id: gone.id }, data: { isActive: false } });
    const rania = await makeStaff(db, it.department.id);
    await db.user.update({ where: { id: rania.id }, data: { fullName: "Rania Gad" } });
    const karim = await makeStaff(db, it.department.id);
    const fac = await makeStaff(db, facilities.department.id);
    const admin = await makeAdmin(db);

    const make = (studentId: string, serviceId: number, title: string, days: number) =>
      insertRequest(db, {
        title,
        description: "Details of the request.",
        studentId,
        serviceId,
        createdAt: ago(days),
      });
    const r1 = await make(mariam.id, it.service.id, "Projector flickers", 10);
    const r2 = await make(omar.id, it.service.id, "Socket is loose", 6);
    await moveRequest(db, r2.id, { admin: admin.id, assignTo: rania.id, at: ago(5) });
    const r3 = await make(omar.id, it.service.id, "Wi-Fi drops in Block D", 4);
    await moveRequest(db, r3.id, { admin: admin.id, assignTo: rania.id, at: ago(3.5) });
    await moveRequest(db, r3.id, {
      admin: admin.id,
      by: rania.id,
      status: "IN_PROGRESS",
      at: ago(3),
    });
    const r4 = await make(mariam.id, it.service.id, "Printer jammed", 20);
    await moveRequest(db, r4.id, { admin: admin.id, assignTo: rania.id, at: ago(19) });
    await moveRequest(db, r4.id, {
      admin: admin.id,
      by: rania.id,
      status: "IN_PROGRESS",
      at: ago(10),
    });
    await moveRequest(db, r4.id, {
      admin: admin.id,
      by: rania.id,
      status: "COMPLETED",
      at: ago(2),
    });
    const r5 = await make(omar.id, labService.id, "Book lab 2 for Friday", 3);
    await moveRequest(db, r5.id, { admin: admin.id, status: "REJECTED", at: ago(1) });
    const r6 = await make(mariam.id, facilities.service.id, "Water leak under the sink", 1);
    const r7 = await make(omar.id, facilities.service.id, "Door handle loose", 130);
    await moveRequest(db, r7.id, { admin: admin.id, assignTo: fac.id, at: ago(129) });
    await moveRequest(db, r7.id, {
      admin: admin.id,
      by: fac.id,
      status: "IN_PROGRESS",
      at: ago(125),
    });
    await moveRequest(db, r7.id, {
      admin: admin.id,
      by: fac.id,
      status: "COMPLETED",
      at: ago(120),
    });
    return {
      now,
      it,
      labs,
      facilities,
      library,
      mariam,
      omar,
      rania,
      karim,
      fac,
      admin,
      r1,
      r2,
      r3,
      r4,
      r5,
      r6,
      r7,
      labService,
    };
  }

  describe("the dashboard (US-11)", () => {
    test("users and requests in total, by role and by status", async () => {
      const w = await world();
      const d = (await getAdminDashboard(db, actorOf(w.admin), w.now))!;
      expect(d.users).toEqual({ students: 2, staff: 3, admins: 1, inactive: 1, total: 7 });
      expect(d.requests).toEqual({
        total: 7,
        PENDING: 2 + 1,
        IN_PROGRESS: 1,
        COMPLETED: 2,
        REJECTED: 1,
        unassigned: 2,
      });
      expect(d.closed30d).toEqual({ COMPLETED: 1, REJECTED: 1 });
    });

    test("one row per department: open work, nobody assigned, oldest waiting, completed, typical time", async () => {
      const w = await world();
      const d = (await getAdminDashboard(db, actorOf(w.admin), w.now))!;
      expect(d.departments).toEqual([
        {
          id: w.facilities.department.id,
          name: "Facilities",
          pending: 1,
          inProgress: 0,
          unassigned: 1,
          oldestWaitingSince: w.r6.createdAt.toISOString(),
          completed30d: 0,
          medianDaysToComplete: null,
          activeStaff: 1,
        },
        {
          id: w.it.department.id,
          name: "IT Services",
          pending: 2,
          inProgress: 1,
          unassigned: 1,
          oldestWaitingSince: w.r1.createdAt.toISOString(),
          completed30d: 1,
          medianDaysToComplete: 18,
          activeStaff: 2,
        },
        {
          id: w.library.department.id,
          name: "Library",
          pending: 0,
          inProgress: 0,
          unassigned: 0,
          oldestWaitingSince: null,
          completed30d: 0,
          medianDaysToComplete: null,
          activeStaff: 0,
        },
      ]);
    });

    test("every service category, with its department and how its requests ended", async () => {
      const w = await world();
      const d = (await getAdminDashboard(db, actorOf(w.admin), w.now))!;
      expect(d.categories).toEqual([
        {
          id: w.facilities.category.id,
          name: "Facilities Category",
          departmentName: "Facilities",
          pending: 1,
          inProgress: 0,
          open: 1,
          completed: 1,
          rejected: 0,
          total: 2,
        },
        {
          id: w.labs.id,
          name: "IT Labs",
          departmentName: "IT Services",
          pending: 0,
          inProgress: 0,
          open: 0,
          completed: 0,
          rejected: 1,
          total: 1,
        },
        {
          id: w.it.category.id,
          name: "IT Services Category",
          departmentName: "IT Services",
          pending: 2,
          inProgress: 1,
          open: 3,
          completed: 1,
          rejected: 0,
          total: 4,
        },
        {
          id: w.library.category.id,
          name: "Library Category",
          departmentName: "Library",
          pending: 0,
          inProgress: 0,
          open: 0,
          completed: 0,
          rejected: 0,
          total: 0,
        },
      ]);
    });

    test("weekly flow: eight weeks, oldest first, summing to what was submitted and completed", async () => {
      const w = await world();
      const d = (await getAdminDashboard(db, actorOf(w.admin), w.now))!;
      expect(d.weekly).toHaveLength(8);
      expect(d.weekly.reduce((n, p) => n + p.submitted, 0)).toBe(6);
      expect(d.weekly.reduce((n, p) => n + p.completed, 0)).toBe(1);
      for (const point of d.weekly) expect(point.label).toMatch(/^\d{1,2} [A-Z][a-z]{2}$/);
    });

    test("waiting longest: open and not assigned to anyone, oldest first", async () => {
      const w = await world();
      const d = (await getAdminDashboard(db, actorOf(w.admin), w.now))!;
      expect(d.waitingLongest.map((r) => r.requestNumber)).toEqual([
        w.r1.requestNumber,
        w.r6.requestNumber,
      ]);
      expect(d.waitingLongest[0]).toMatchObject({
        title: "Projector flickers",
        departmentName: "IT Services",
        createdAt: w.r1.createdAt.toISOString(),
      });
    });

    test("30 days means 30 days: a completion 45 days ago counts only in the typical time", async () => {
      const w = await world();
      const ago = (days: number) => new Date(w.now.getTime() - days * DAY);
      const r = await insertRequest(db, {
        title: "Library card renewal",
        description: "Details of the request.",
        studentId: w.omar.id,
        serviceId: w.library.service.id,
        createdAt: ago(50),
      });
      const librarian = await makeStaff(db, w.library.department.id);
      await moveRequest(db, r.id, {
        admin: w.admin.id,
        by: librarian.id,
        assignTo: librarian.id,
        status: "COMPLETED",
        at: ago(45),
      });
      const d = (await getAdminDashboard(db, actorOf(w.admin), w.now))!;
      const library = d.departments.find((x) => x.name === "Library")!;
      expect(library.completed30d).toBe(0);
      expect(library.medianDaysToComplete).toBe(5);
      expect(d.closed30d.COMPLETED).toBe(1);
    });

    test("rows dated after the moment the figures are for never break the weekly flow", async () => {
      const w = await world();
      // Figures for 30 days ago. Every request of the world but r7 was sent later, more than a
      // week after that moment, so past the last week shown; r7 is older than eight weeks.
      const then = new Date(w.now.getTime() - 30 * DAY);
      const d = (await getAdminDashboard(db, actorOf(w.admin), then))!;
      expect(d.weekly).toHaveLength(8);
      expect(d.weekly.reduce((n, p) => n + p.submitted + p.completed, 0)).toBe(0);
    });

    test("an empty system shows zeros, not errors", async () => {
      const admin = await makeAdmin(db);
      const d = (await getAdminDashboard(db, actorOf(admin)))!;
      expect(d.requests.total).toBe(0);
      expect(d.departments).toEqual([]);
      expect(d.weekly.every((p) => p.submitted === 0 && p.completed === 0)).toBe(true);
      expect(d.waitingLongest).toEqual([]);
    });

    test("nobody but an admin gets the figures", async () => {
      const w = await world();
      for (const someone of [w.mariam, w.rania]) {
        expect(await getAdminDashboard(db, actorOf(someone), w.now)).toBeNull();
      }
    });
  });

  describe("All requests (US-13)", () => {
    const list = (
      w: Awaited<ReturnType<typeof world>>,
      params: Parameters<typeof parseAdminRequestParams>[0] = {},
    ) => listAllRequests(db, actorOf(w.admin), parseAdminRequestParams(params));
    const numbers = (page: { rows: { requestNumber: string }[] }) =>
      page.rows.map((r) => r.requestNumber);

    test("every department's open requests by default, waiting longest first", async () => {
      const w = await world();
      const page = await list(w);
      expect(numbers(page)).toEqual([w.r1, w.r2, w.r3, w.r6].map((r) => r.requestNumber));
      expect(page.counts).toEqual({ PENDING: 3, IN_PROGRESS: 1, COMPLETED: 2, REJECTED: 1 });
      expect(page.total).toBe(4);
      expect(page.rows[1]).toMatchObject({
        title: "Socket is loose",
        departmentName: "IT Services",
        categoryName: "IT Services Category",
        assignee: { fullName: "Rania Gad" },
        student: { fullName: w.omar.fullName, studentCode: w.omar.studentCode },
      });
      expect(page.departments.map((d) => d.name)).toEqual(["Facilities", "IT Services", "Library"]);
    });

    test("department, category, status and assignment filters combine", async () => {
      const w = await world();
      expect(
        numbers(await list(w, { department: String(w.it.department.id), status: "all" })),
      ).toEqual([w.r4, w.r1, w.r2, w.r3, w.r5].map((r) => r.requestNumber));
      expect(numbers(await list(w, { category: String(w.labs.id), status: "all" }))).toEqual([
        w.r5.requestNumber,
      ]);
      expect(numbers(await list(w, { assigned: "unassigned" }))).toEqual([
        w.r1.requestNumber,
        w.r6.requestNumber,
      ]);
      expect(numbers(await list(w, { assigned: "assigned", status: "COMPLETED" }))).toEqual([
        w.r7.requestNumber,
        w.r4.requestNumber,
      ]);
      // The status counts follow the other filters, never the status itself.
      expect(
        (await list(w, { department: String(w.facilities.department.id), status: "COMPLETED" }))
          .counts,
      ).toEqual({
        PENDING: 1,
        IN_PROGRESS: 0,
        COMPLETED: 1,
        REJECTED: 0,
      });
    });

    test("one service exactly, by its id: no other service's requests, whatever their titles", async () => {
      const w = await world();
      // Another service's request that mentions this service's name in its title.
      await insertRequest(db, {
        title: `Question about ${w.it.service.name}`,
        description: "A request about the other service, sent to this one.",
        studentId: w.mariam.id,
        serviceId: w.labService.id,
        createdAt: w.now,
      });
      const page = await list(w, { service: String(w.it.service.id), status: "all" });
      expect(numbers(page)).toEqual([w.r4, w.r1, w.r2, w.r3].map((r) => r.requestNumber));
      expect(page.service).toEqual({ id: w.it.service.id, name: w.it.service.name });
      // An unknown service shows nothing, and names no service.
      const none = await list(w, { service: "999999", status: "all" });
      expect(none.rows).toEqual([]);
      expect(none.service).toBeNull();
      expect((await list(w)).service).toBeNull();
    });

    test("search by number, title, service, student name or code, or assignee", async () => {
      const w = await world();
      const find = async (q: string) => numbers(await list(w, { q, status: "all" }));
      expect(await find(w.r3.requestNumber)).toEqual([w.r3.requestNumber]);
      expect(await find("projector")).toEqual([w.r1.requestNumber]);
      expect(await find("lab booking")).toEqual([w.r5.requestNumber]);
      expect(await find("mariam")).toEqual([w.r4, w.r1, w.r6].map((r) => r.requestNumber));
      expect(await find(w.omar.studentCode!)).toEqual(
        [w.r7, w.r2, w.r3, w.r5].map((r) => r.requestNumber),
      );
      expect(await find("rania")).toEqual([w.r4, w.r2, w.r3].map((r) => r.requestNumber));
      expect(await find("%")).toEqual([]);
    });

    test("closed in the last 30 days: the requests behind the dashboard's figures", async () => {
      const w = await world();
      // r4 was completed 2 days ago, r7 120 days ago; r5 was rejected yesterday.
      expect(numbers(await list(w, { status: "COMPLETED", closed: "30d" }))).toEqual([
        w.r4.requestNumber,
      ]);
      expect(numbers(await list(w, { status: "REJECTED", closed: "30d" }))).toEqual([
        w.r5.requestNumber,
      ]);
      expect(numbers(await list(w, { status: "COMPLETED" }))).toHaveLength(2);
    });

    test("sorting by newest and by last update", async () => {
      const w = await world();
      expect(numbers(await list(w, { sort: "newest" }))).toEqual(
        [w.r6, w.r3, w.r2, w.r1].map((r) => r.requestNumber),
      );
      await db.serviceRequest.update({
        where: { id: w.r1.id },
        data: { title: "Projector flickers badly" },
      });
      expect(numbers(await list(w, { sort: "updated" }))[0]).toBe(w.r1.requestNumber);
    });

    test("pages of twenty, and a page past the end shows the last one", async () => {
      const w = await world();
      for (let i = 0; i < 21; i += 1) {
        await insertRequest(db, {
          title: `Bulk ${i}`,
          description: "Details of the request.",
          studentId: w.omar.id,
          serviceId: w.facilities.service.id,
        });
      }
      const second = await list(w, { page: "9" });
      expect(second).toMatchObject({ total: 25, page: 2, pageCount: 2 });
      expect(second.rows).toHaveLength(5);
    });

    test("nobody but an admin gets the list", async () => {
      const w = await world();
      for (const someone of [w.mariam, w.rania]) {
        const page = await listAllRequests(db, actorOf(someone), parseAdminRequestParams({}));
        expect(page.rows).toEqual([]);
        expect(page.total).toBe(0);
      }
    });
  });
});
