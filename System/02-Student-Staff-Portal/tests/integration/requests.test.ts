import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { createRequest } from "@/features/requests/create-request";
import { listMyRequests } from "@/features/requests/my-requests";

import {
  insertRequest,
  makeAdmin,
  makeDepartment,
  makeStaff,
  makeStudent,
  moveRequest,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 60));

const input = {
  title: "Printer in lab 3 is jammed",
  description: "The printer shows a paper jam error after every page.",
  location: "",
};

describe.skipIf(!hasTestDatabase)("creating requests against PostgreSQL", () => {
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

  test("a request is created Pending, numbered by the database, with its first timeline row", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);

    const result = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
    });
    expect(result).toMatchObject({ ok: true, duplicate: false });
    if (!result.ok) return;
    expect(result.requestNumber).toMatch(new RegExp(`^REQ-${new Date().getFullYear()}-\\d{6}$`));

    const stored = await db.serviceRequest.findUniqueOrThrow({
      where: { requestNumber: result.requestNumber },
      include: { history: true },
    });
    expect(stored).toMatchObject({
      studentId: student.id,
      serviceId: it.service.id,
      title: input.title,
      description: input.description,
      location: null,
      status: "PENDING",
      assignedStaffId: null,
      rejectionReason: null,
    });
    expect(stored.history).toHaveLength(1);
    expect(stored.history[0]).toMatchObject({
      kind: "CREATED",
      oldStatus: null,
      newStatus: "PENDING",
      changedById: student.id,
    });
  });

  test("after request number 999999, a request is refused with a clear reason, and nothing is written", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    await db.$executeRawUnsafe("ALTER SEQUENCE request_number_seq RESTART WITH 999999");
    const last = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
    });
    expect(last).toMatchObject({ ok: true });
    if (last.ok) expect(last.requestNumber).toMatch(/-999999$/);

    const next = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
      title: "A different request",
    });
    expect(next).toEqual({ ok: false, reason: "numbersExhausted" });
    expect(await db.serviceRequest.count()).toBe(1);
    expect(await db.requestStatusHistory.count()).toBe(1);
  });

  test("it reaches the department responsible for the service's category", async () => {
    const it = await makeDepartment(db, "IT Services");
    const maintenance = await makeDepartment(db, "Facilities Maintenance");
    const student = await makeStudent(db);
    const a = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
    });
    const b = await createRequest(db, {
      studentId: student.id,
      serviceId: maintenance.locationService.id,
      ...input,
      location: "Main Building, Hall C2",
    });
    const departmentOf = async (n: string) =>
      (
        await db.serviceRequest.findUniqueOrThrow({
          where: { requestNumber: n },
          select: { service: { select: { category: { select: { departmentId: true } } } } },
        })
      ).service.category.departmentId;
    expect(a.ok && (await departmentOf(a.requestNumber))).toBe(it.department.id);
    expect(b.ok && (await departmentOf(b.requestNumber))).toBe(maintenance.department.id);
  });

  test("nobody is notified: the student made it, and nobody is assigned yet", async () => {
    const it = await makeDepartment(db, "IT Services");
    await makeStaff(db, it.department.id);
    const student = await makeStudent(db);
    await createRequest(db, { studentId: student.id, serviceId: it.service.id, ...input });
    expect(await db.notification.count()).toBe(0);
  });

  test("a service that asks for a location needs one; others store none", async () => {
    const maintenance = await makeDepartment(db, "Facilities Maintenance");
    const student = await makeStudent(db);
    const missing = await createRequest(db, {
      studentId: student.id,
      serviceId: maintenance.locationService.id,
      ...input,
    });
    expect(missing).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: { location: "Say where the problem is, for example the building and room." },
    });
    const ignored = await createRequest(db, {
      studentId: student.id,
      serviceId: maintenance.service.id,
      ...input,
      location: "Somewhere",
    });
    expect(ignored.ok).toBe(true);
    expect(await db.serviceRequest.findMany({ select: { location: true } })).toEqual([
      { location: null },
    ]);
  });

  test("invalid fields change nothing", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const result = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      title: "",
      description: "short",
      location: "",
    });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("an inactive or unknown service takes no requests", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    await db.service.update({ where: { id: it.service.id }, data: { isActive: false } });
    for (const serviceId of [it.service.id, 999_999]) {
      expect(await createRequest(db, { studentId: student.id, serviceId, ...input })).toEqual({
        ok: false,
        reason: "unavailable",
      });
    }
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("only an active student can send a request", async () => {
    const it = await makeDepartment(db, "IT Services");
    const staff = await makeStaff(db, it.department.id);
    const inactive = await makeStudent(db);
    await db.user.update({ where: { id: inactive.id }, data: { isActive: false } });
    for (const studentId of [staff.id, inactive.id, "no-such-user"]) {
      expect(await createRequest(db, { studentId, serviceId: it.service.id, ...input })).toEqual({
        ok: false,
        reason: "notAllowed",
      });
    }
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("a student whose student record was deactivated can't send a request", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    await db.studentRecord.update({
      where: { studentCode: student.studentCode! },
      data: { isActive: false },
    });
    expect(
      await createRequest(db, { studentId: student.id, serviceId: it.service.id, ...input }),
    ).toEqual({ ok: false, reason: "notAllowed" });
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("the same text after the first request was closed is a new request", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const first = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
    });
    if (!first.ok) throw new Error("first request failed");
    const admin = await makeAdmin(db);
    await moveRequest(
      db,
      (await db.serviceRequest.findUniqueOrThrow({ where: { requestNumber: first.requestNumber } }))
        .id,
      {
        admin: admin.id,
        status: "REJECTED",
        reason: "Please send it to the right office.",
      },
    );
    const again = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
    });
    expect(again).toMatchObject({ ok: true, duplicate: false });
    expect(await db.serviceRequest.count()).toBe(2);
  });

  test("sending the same request again returns the first one instead of a copy", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const first = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
    });
    const again = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
      title: `  ${input.title} `,
    });
    expect(first.ok && again.ok).toBe(true);
    if (!first.ok || !again.ok) return;
    expect(again).toEqual({ ok: true, requestNumber: first.requestNumber, duplicate: true });
    expect(await db.serviceRequest.count()).toBe(1);
    expect(await db.requestStatusHistory.count()).toBe(1);

    // A different request, or the same one from another student, is new.
    const different = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
      title: "Printer in lab 4 is jammed",
    });
    const other = await makeStudent(db);
    const theirs = await createRequest(db, {
      studentId: other.id,
      serviceId: it.service.id,
      ...input,
    });
    expect(different.ok && !different.duplicate).toBe(true);
    expect(theirs.ok && !theirs.duplicate).toBe(true);
    expect(await db.serviceRequest.count()).toBe(3);
  });

  test("requests that differ in service, description or location are never merged", async () => {
    const it = await makeDepartment(db, "IT Services");
    const maintenance = await makeDepartment(db, "Facilities Maintenance");
    const student = await makeStudent(db);
    const send = (fields: Partial<typeof input> & { serviceId?: number }) =>
      createRequest(db, {
        studentId: student.id,
        serviceId: it.service.id,
        ...input,
        ...fields,
      });

    const results = [
      await send({}),
      // The same words for another service.
      await send({ serviceId: maintenance.service.id }),
      // Only the description differs.
      await send({ description: `${input.description} It started this morning.` }),
      // The same problem in two rooms.
      await send({ serviceId: maintenance.locationService.id, location: "Hall C2" }),
      await send({ serviceId: maintenance.locationService.id, location: "Hall C3" }),
    ];
    expect(results.map((r) => r.ok && !r.duplicate)).toEqual([true, true, true, true, true]);
    const numbers = results.map((r) => (r.ok ? r.requestNumber : ""));
    expect(new Set(numbers).size).toBe(5);
    expect(await db.serviceRequest.count()).toBe(5);
    expect(await db.requestStatusHistory.count()).toBe(5);
  });

  test("once the earlier request is in progress or completed, the same text is a new request", async () => {
    const it = await makeDepartment(db, "IT Services");
    const staff = await makeStaff(db, it.department.id);
    const student = await makeStudent(db);
    const send = () =>
      createRequest(db, { studentId: student.id, serviceId: it.service.id, ...input });

    const first = await send();
    if (!first.ok) throw new Error("first request failed");
    const admin = await makeAdmin(db);
    const firstId = (
      await db.serviceRequest.findUniqueOrThrow({ where: { requestNumber: first.requestNumber } })
    ).id;
    await moveRequest(db, firstId, { admin: admin.id, assignTo: staff.id, status: "IN_PROGRESS" });
    const second = await send();
    expect(second).toMatchObject({ ok: true, duplicate: false });
    if (!second.ok) return;
    expect(second.requestNumber).not.toBe(first.requestNumber);

    await moveRequest(db, firstId, { admin: admin.id, status: "COMPLETED" });
    // The second one is still Pending, so a third identical send is its copy...
    expect(await send()).toEqual({
      ok: true,
      requestNumber: second.requestNumber,
      duplicate: true,
    });
    expect(await db.serviceRequest.count()).toBe(2);
  });

  test("one student sending several different requests at the same moment gets all of them", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const results = await Promise.all(
      ["Printer in lab 3", "Projector in room 12", "Wi-Fi in the library", "Scanner in lab 1"].map(
        (title) =>
          createRequest(
            db,
            { studentId: student.id, serviceId: it.service.id, ...input, title },
            pause,
          ),
      ),
    );
    expect(results.every((r) => r.ok && !r.duplicate)).toBe(true);
    expect(await db.serviceRequest.count({ where: { studentId: student.id } })).toBe(4);
  });

  test("the same request older than the duplicate window is a new request", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const first = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
    });
    if (!first.ok) throw new Error("first request failed");
    await db.serviceRequest.update({
      where: { requestNumber: first.requestNumber },
      data: { createdAt: new Date(Date.now() - 11 * 60 * 1000) },
    });
    const later = await createRequest(db, {
      studentId: student.id,
      serviceId: it.service.id,
      ...input,
    });
    expect(later.ok && later.duplicate).toBe(false);
    expect(await db.serviceRequest.count()).toBe(2);
  });

  test(
    "ten identical submissions at once create exactly one request",
    { timeout: 20_000 },
    async () => {
      const it = await makeDepartment(db, "IT Services");
      const student = await makeStudent(db);
      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          // Each waits between its checks and its insert, where a copy would slip in.
          createRequest(db, { studentId: student.id, serviceId: it.service.id, ...input }, pause),
        ),
      );
      expect(results.every((r) => r.ok)).toBe(true);
      const numbers = new Set(results.map((r) => (r.ok ? r.requestNumber : "")));
      expect(numbers.size).toBe(1);
      expect(results.filter((r) => r.ok && !r.duplicate)).toHaveLength(1);
      expect(await db.serviceRequest.count()).toBe(1);
      expect(await db.requestStatusHistory.count()).toBe(1);
    },
  );

  test("different requests at once all succeed with unique numbers", async () => {
    const it = await makeDepartment(db, "IT Services");
    const students = await Promise.all(Array.from({ length: 4 }, () => makeStudent(db)));
    const results = await Promise.all(
      students.flatMap((s) =>
        [1, 2, 3].map((n) =>
          createRequest(db, {
            studentId: s.id,
            serviceId: it.service.id,
            ...input,
            title: `${input.title} ${n}`,
          }),
        ),
      ),
    );
    expect(results.every((r) => r.ok && !r.duplicate)).toBe(true);
    const numbers = results.map((r) => (r.ok ? r.requestNumber : ""));
    expect(new Set(numbers).size).toBe(12);
    expect(await db.serviceRequest.count()).toBe(12);
    expect(await db.requestStatusHistory.count()).toBe(12);
  });

  test("a service switched off while the form was open refuses the request", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const [deactivated, created] = await Promise.all([
      db.service.update({ where: { id: it.service.id }, data: { isActive: false } }),
      createRequest(db, { studentId: student.id, serviceId: it.service.id, ...input }),
    ]);
    expect(deactivated.isActive).toBe(false);
    // Either order is consistent: created before the switch, or refused with nothing written.
    expect(created.ok || created.reason === "unavailable").toBe(true);
    expect(await db.serviceRequest.count()).toBe(created.ok ? 1 : 0);
  });
});

describe.skipIf(!hasTestDatabase)("listing a student's requests", () => {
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

  const DAY = 24 * 60 * 60 * 1000;

  async function world() {
    const it = await makeDepartment(db, "IT Services");
    const affairs = await makeDepartment(db, "Student Affairs Office");
    const staff = await makeStaff(db, it.department.id);
    const admin = await makeAdmin(db);
    const me = await makeStudent(db);
    const other = await makeStudent(db);
    const make = async (
      studentId: string,
      serviceId: number,
      title: string,
      daysAgo: number,
      to?: "IN_PROGRESS" | "REJECTED",
    ) => {
      const r = await insertRequest(db, {
        title,
        description: "Details of the request.",
        studentId,
        serviceId,
        createdAt: new Date(Date.now() - daysAgo * DAY),
      });
      if (to) {
        await moveRequest(db, r.id, {
          admin: admin.id,
          assignTo: to === "IN_PROGRESS" ? staff.id : undefined,
          status: to,
        });
      }
      return r;
    };
    const wifi = await make(me.id, it.service.id, "Wi-Fi drops in Block D", 5, "IN_PROGRESS");
    const card = await make(me.id, affairs.service.id, "Lost my ID card", 3);
    const visa = await make(me.id, affairs.service.id, "Certificate for my visa", 1, "REJECTED");
    await make(other.id, it.service.id, "Another student's Wi-Fi", 0);
    return { me, other, wifi, card, visa };
  }

  test("lists only the student's own requests, newest first, with counts by status", async () => {
    const { me, wifi, card, visa } = await world();
    const page = await listMyRequests(db, me.id, {
      query: "",
      status: null,
      sort: "newest",
      page: 1,
    });
    expect(page.rows.map((r) => r.requestNumber)).toEqual([
      visa.requestNumber,
      card.requestNumber,
      wifi.requestNumber,
    ]);
    expect(page.rows[0]).toMatchObject({
      title: "Certificate for my visa",
      status: "REJECTED",
      serviceName: "Student Affairs Office Service",
      departmentName: "Student Affairs Office",
    });
    expect(page.counts).toEqual({ PENDING: 1, IN_PROGRESS: 1, COMPLETED: 0, REJECTED: 1 });
    expect(page).toMatchObject({ total: 3, everything: 3, page: 1, pageCount: 1 });
    expect(JSON.stringify(page)).not.toContain("Another student");

    // Searching for another student's request, by its title or its number, finds nothing.
    const theirs = await db.serviceRequest.findFirstOrThrow({
      where: { title: "Another student's Wi-Fi" },
    });
    for (const query of ["Another student", theirs.requestNumber]) {
      expect(
        await listMyRequests(db, me.id, { query, status: null, sort: "newest", page: 1 }),
      ).toMatchObject({ rows: [], total: 0 });
    }
  });

  test("filters by status, searches number, title and service, and sorts", async () => {
    const { me, wifi, card, visa } = await world();
    const list = (o: Partial<Parameters<typeof listMyRequests>[2]>) =>
      listMyRequests(db, me.id, { query: "", status: null, sort: "newest", page: 1, ...o });

    expect((await list({ status: "PENDING" })).rows.map((r) => r.title)).toEqual([
      "Lost my ID card",
    ]);
    expect((await list({ query: "wi-fi" })).rows.map((r) => r.title)).toEqual([
      "Wi-Fi drops in Block D",
    ]);
    expect((await list({ query: wifi.requestNumber.slice(-6) })).rows).toHaveLength(1);
    expect((await list({ query: "student affairs office service" })).total).toBe(2);
    expect((await list({ query: "Another student" })).total).toBe(0);
    // Counts follow the search, not the status filter.
    expect((await list({ query: "card", status: "REJECTED" })).counts).toEqual({
      PENDING: 1,
      IN_PROGRESS: 0,
      COMPLETED: 0,
      REJECTED: 0,
    });

    expect((await list({ sort: "oldest" })).rows.map((r) => r.requestNumber)).toEqual([
      wifi.requestNumber,
      card.requestNumber,
      visa.requestNumber,
    ]);
    await db.serviceRequest.update({
      where: { id: card.id },
      data: { title: "Lost my student ID card" },
    });
    expect((await list({ sort: "updated" })).rows[0]?.requestNumber).toBe(card.requestNumber);
  });

  test("% and _ in a search are plain characters, not wildcards", async () => {
    const it = await makeDepartment(db, "IT Services");
    const me = await makeStudent(db);
    for (const title of ["Printer 100% broken", "Lab_2 projector", "Wi-Fi drops"]) {
      await insertRequest(db, {
        title,
        description: "Details of the request.",
        studentId: me.id,
        serviceId: it.service.id,
      });
    }
    const titles = async (query: string) =>
      (await listMyRequests(db, me.id, { query, status: null, sort: "newest", page: 1 })).rows.map(
        (r) => r.title,
      );
    expect(await titles("%")).toEqual(["Printer 100% broken"]);
    expect(await titles("_")).toEqual(["Lab_2 projector"]);
    expect(await titles("\\")).toEqual([]);
  });

  test("pages hold twenty requests (spec §9), and a page past the end shows the last one", async () => {
    const it = await makeDepartment(db, "IT Services");
    const me = await makeStudent(db);
    for (let i = 0; i < 23; i += 1) {
      await insertRequest(db, {
        title: `Request ${i}`,
        description: "Details of the request.",
        studentId: me.id,
        serviceId: it.service.id,
        createdAt: new Date(Date.now() - i * 60_000),
      });
    }
    const list = (page: number) =>
      listMyRequests(db, me.id, { query: "", status: null, sort: "newest", page });
    const first = await list(1);
    expect(first.rows).toHaveLength(20);
    expect(first).toMatchObject({ total: 23, pageCount: 2, page: 1 });
    expect((await list(2)).rows.map((r) => r.title)).toEqual([
      "Request 20",
      "Request 21",
      "Request 22",
    ]);
    const beyond = await list(9);
    expect(beyond.page).toBe(2);
    expect(beyond.rows).toHaveLength(3);
  });

  test("a student with no requests gets an empty first page", async () => {
    const me = await makeStudent(db);
    expect(
      await listMyRequests(db, me.id, { query: "", status: null, sort: "newest", page: 1 }),
    ).toMatchObject({ rows: [], total: 0, everything: 0, page: 1, pageCount: 1 });
  });
});
