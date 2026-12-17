import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { parseQueueParams } from "@/features/queue/queue-params";
import { listQueue, QUEUE_PAGE_SIZE } from "@/features/queue/queue";

import {
  actorOf,
  assignRequest,
  changeStatus,
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const params = (p: Record<string, string | undefined> = {}) => parseQueueParams(p);

describe.skipIf(!hasTestDatabase)("the staff queue against PostgreSQL", () => {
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

  /**
   * IT Services: mine (pending), mine (in progress), mine (completed), a colleague's, an
   * unassigned one. Library: one request nobody in IT may see.
   */
  async function setup() {
    const it = await makeDepartment(db, "IT Services");
    const library = await makeDepartment(db, "Library");
    const student = await makeStudent(db);
    const staff = await makeStaff(db, it.department.id);
    const colleague = await makeStaff(db, it.department.id);
    const librarian = await makeStaff(db, library.department.id);
    const admin = await makeAdmin(db);
    const day = 24 * 60 * 60 * 1000;
    const make = async (title: string, daysAgo: number, departmentService = it.service.id) => {
      const r = await makeRequest(db, student.id, departmentService);
      return db.serviceRequest.update({
        where: { id: r.id },
        data: { title, createdAt: new Date(Date.now() - daysAgo * day) },
      });
    };
    const minePending = await make("Mine waiting", 5);
    const mineWorking = await make("Mine in progress", 4);
    const mineDone = await make("Mine finished", 10);
    const theirs = await make("Colleague's request", 3);
    const nobody = await make("Nobody has this yet", 2);
    const libraryOnly = await make("Library card renewal", 1, library.service.id);
    for (const r of [minePending, mineWorking, mineDone]) {
      await assignRequest(db, r.id, { by: admin.id, to: staff.id });
    }
    await assignRequest(db, theirs.id, { by: admin.id, to: colleague.id });
    await assignRequest(db, libraryOnly.id, { by: admin.id, to: librarian.id });
    await changeStatus(db, mineWorking.id, { by: staff.id, from: "PENDING", to: "IN_PROGRESS" });
    await changeStatus(db, mineDone.id, { by: staff.id, from: "PENDING", to: "IN_PROGRESS" });
    await changeStatus(db, mineDone.id, { by: staff.id, from: "IN_PROGRESS", to: "COMPLETED" });
    return {
      it,
      staff,
      colleague,
      librarian,
      student,
      minePending,
      mineWorking,
      mineDone,
      theirs,
      nobody,
      libraryOnly,
    };
  }

  test("'Assigned to me' shows my open requests, oldest first", async () => {
    const { staff } = await setup();
    const page = await listQueue(db, actorOf(staff), params());
    expect(page.rows.map((r) => r.title)).toEqual(["Mine waiting", "Mine in progress"]);
    expect(page.rows.every((r) => r.assignedToMe)).toBe(true);
    expect(page.tabs).toEqual({ mine: 2, department: 4, unassigned: 1 });
  });

  test("'My department' shows every open request of the department, assigned or not", async () => {
    const { staff, colleague } = await setup();
    const page = await listQueue(db, actorOf(staff), params({ view: "department" }));
    expect(page.rows.map((r) => r.title)).toEqual([
      "Mine waiting",
      "Mine in progress",
      "Colleague's request",
      "Nobody has this yet",
    ]);
    expect(page.rows.map((r) => r.assignee?.fullName ?? null)).toEqual([
      staff.fullName,
      staff.fullName,
      colleague.fullName,
      null,
    ]);
  });

  test("another department's requests never appear, whatever the filters", async () => {
    const { staff } = await setup();
    for (const p of [
      { view: "department", status: "all" },
      { view: "department", status: "all", q: "Library" },
      { view: "mine", status: "all", q: "renewal" },
    ]) {
      const page = await listQueue(db, actorOf(staff), params(p));
      expect(page.rows.map((r) => r.title)).not.toContain("Library card renewal");
    }
  });

  test("'unassigned only' shows the requests waiting for an admin to assign them", async () => {
    const { staff } = await setup();
    const page = await listQueue(
      db,
      actorOf(staff),
      params({ view: "department", unassigned: "1" }),
    );
    expect(page.rows.map((r) => r.title)).toEqual(["Nobody has this yet"]);
  });

  test("status counts follow the tab and search; the status filter doesn't change them", async () => {
    const { staff } = await setup();
    const page = await listQueue(db, actorOf(staff), params({ status: "COMPLETED" }));
    expect(page.rows.map((r) => r.title)).toEqual(["Mine finished"]);
    expect(page.counts).toEqual({ PENDING: 1, IN_PROGRESS: 1, COMPLETED: 1, REJECTED: 0 });
    const all = await listQueue(db, actorOf(staff), params({ status: "all", view: "department" }));
    expect(all.total).toBe(5);
  });

  test("search finds by number, title, service, student name and student code", async () => {
    const { staff, student, nobody } = await setup();
    const find = async (q: string) =>
      (
        await listQueue(db, actorOf(staff), params({ view: "department", status: "all", q }))
      ).rows.map((r) => r.title);
    expect(await find(nobody.requestNumber)).toEqual(["Nobody has this yet"]);
    expect(await find("COLLEAGUE")).toEqual(["Colleague's request"]);
    expect(await find("IT Services Service")).toHaveLength(5);
    expect(await find(student.fullName)).toHaveLength(5);
    expect(await find(student.studentCode!)).toHaveLength(5);
    expect(await find("no such thing")).toEqual([]);
  });

  test("sorts by newest and by last update too", async () => {
    const { staff, mineWorking } = await setup();
    const newest = await listQueue(
      db,
      actorOf(staff),
      params({ view: "department", sort: "newest" }),
    );
    expect(newest.rows[0]!.title).toBe("Nobody has this yet");
    await db.serviceRequest.update({ where: { id: mineWorking.id }, data: { location: "Lab 2" } });
    const updated = await listQueue(
      db,
      actorOf(staff),
      params({ view: "department", sort: "updated" }),
    );
    expect(updated.rows[0]!.title).toBe("Mine in progress");
  });

  test("rows carry the student's name and code, never account ids", async () => {
    const { staff, student, colleague } = await setup();
    const page = await listQueue(db, actorOf(staff), params({ view: "department" }));
    expect(page.rows[0]!.student).toEqual({
      fullName: student.fullName,
      studentCode: student.studentCode,
    });
    const json = JSON.stringify(page);
    for (const id of [staff.id, colleague.id, student.id]) expect(json).not.toContain(id);
  });

  test("twenty to a page; a page past the end shows the last one", async () => {
    const { staff, student, it, minePending } = await setup();
    const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN" } });
    for (let n = 0; n < 22; n += 1) {
      const r = await makeRequest(db, student.id, it.service.id);
      await assignRequest(db, r.id, { by: admin.id, to: staff.id });
    }
    const first = await listQueue(db, actorOf(staff), params());
    expect(first.rows).toHaveLength(QUEUE_PAGE_SIZE);
    expect(first.pageCount).toBe(2);
    expect(first.rows[0]!.requestNumber).toBe(minePending.requestNumber);
    const last = await listQueue(db, actorOf(staff), params({ page: "99" }));
    expect(last.page).toBe(2);
    expect(last.rows).toHaveLength(24 - QUEUE_PAGE_SIZE);
  });

  test("a staff member with nothing yet gets an empty queue, not an error", async () => {
    const lonely = await makeDepartment(db, "Sports");
    const staff = await makeStaff(db, lonely.department.id);
    const page = await listQueue(db, actorOf(staff), params());
    expect(page).toMatchObject({
      rows: [],
      total: 0,
      page: 1,
      pageCount: 1,
      tabs: { mine: 0, department: 0, unassigned: 0 },
    });
  });

  test("anyone but staff gets nothing (the page also refuses them)", async () => {
    const { student } = await setup();
    const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN" } });
    for (const user of [student, admin]) {
      const page = await listQueue(
        db,
        actorOf(user),
        params({ view: "department", status: "all" }),
      );
      expect(page.total).toBe(0);
    }
  });
});
