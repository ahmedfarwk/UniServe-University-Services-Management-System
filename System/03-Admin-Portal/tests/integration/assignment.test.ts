import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  assignableStaff,
  assignRequestTo,
  ASSIGN_REPEAT_WINDOW_MS,
} from "@/features/requests/assign-request";
import { changeRequestStatus } from "@/features/requests/change-status";

import {
  actorOf,
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
  moveRequest,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const CLIENT = "local";

describe.skipIf(!hasTestDatabase)("assigning requests (US-14, design §6.3)", () => {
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

  /** IT Services (two staff), Facilities (one), two admins, and a Pending IT request. */
  async function setup() {
    const it = await makeDepartment(db, "IT Services");
    const facilities = await makeDepartment(db, "Facilities");
    const student = await makeStudent(db);
    const staff = await makeStaff(db, it.department.id);
    const colleague = await makeStaff(db, it.department.id);
    const outsider = await makeStaff(db, facilities.department.id);
    const admin = await makeAdmin(db);
    const otherAdmin = await makeAdmin(db);
    const request = await makeRequest(db, student.id, it.service.id);
    return { it, facilities, student, staff, colleague, outsider, admin, otherAdmin, request };
  }

  const assign = (
    actor: { id: string; role: "STUDENT" | "STAFF" | "ADMIN"; departmentId: number | null },
    requestNumber: string,
    staffId: string,
    expectedAssigneeId: string | null = null,
  ) =>
    assignRequestTo(db, {
      actor: actorOf(actor),
      requestNumber,
      staffId,
      expectedAssigneeId,
      clientKey: CLIENT,
    });

  const stateOf = async (id: number) => {
    const r = await db.serviceRequest.findUniqueOrThrow({
      where: { id },
      include: { history: { orderBy: { id: "asc" } } },
    });
    return {
      assignedStaffId: r.assignedStaffId,
      status: r.status,
      kinds: r.history.map((h) => h.kind),
      notifications: await db.notification.count({ where: { requestId: id } }),
      audits: await db.auditEvent.count({ where: { action: "REQUEST_ASSIGNED" } }),
    };
  };

  test("an admin assigns a pending request: assignee, timeline, notifications and audit", async () => {
    const { admin, staff, student, request } = await setup();
    expect(await assign(admin, request.requestNumber, staff.id)).toEqual({
      ok: true,
      duplicate: false,
    });
    const r = await db.serviceRequest.findUniqueOrThrow({
      where: { id: request.id },
      include: { history: { orderBy: { id: "asc" } } },
    });
    expect(r.assignedStaffId).toBe(staff.id);
    expect(r.status).toBe("PENDING");
    expect(r.history.at(-1)).toMatchObject({
      kind: "ASSIGNED",
      assignedToId: staff.id,
      changedById: admin.id,
    });
    const notes = await db.notification.findMany({ where: { requestId: request.id } });
    expect(notes.map((n) => n.userId).sort()).toEqual([staff.id, student.id].sort());
    expect(notes.find((n) => n.userId === staff.id)?.message).toBe(
      `${admin.fullName} assigned you ${request.requestNumber}: “${request.title}”.`,
    );
    expect(notes.find((n) => n.userId === student.id)?.message).toBe(
      `Your request ${request.requestNumber}: “${request.title}” was assigned to ${staff.fullName}.`,
    );
    const audit = await db.auditEvent.findFirstOrThrow({ where: { action: "REQUEST_ASSIGNED" } });
    expect(audit).toMatchObject({ actorId: admin.id, targetId: staff.id, clientKey: CLIENT });
    expect(audit.detail).toBe(`${request.requestNumber} >${staff.id}`);
  });

  test("reassigning an in-progress request moves it; only the new assignee is told", async () => {
    const { admin, staff, colleague, student, request } = await setup();
    await moveRequest(db, request.id, { admin: admin.id, assignTo: staff.id });
    await moveRequest(db, request.id, { admin: admin.id, by: staff.id, status: "IN_PROGRESS" });
    expect(await assign(admin, request.requestNumber, colleague.id, staff.id)).toMatchObject({
      ok: true,
    });
    const after = await stateOf(request.id);
    expect(after).toMatchObject({ assignedStaffId: colleague.id, status: "IN_PROGRESS" });
    const told = await db.notification.findMany({ where: { requestId: request.id } });
    expect(told.map((n) => n.userId).sort()).toEqual([colleague.id, student.id].sort());
    // The previous assignee lost the request: their next status change is refused.
    expect(
      await changeRequestStatus(db, {
        actor: actorOf(staff),
        requestNumber: request.requestNumber,
        expected: "IN_PROGRESS",
        to: "COMPLETED",
        clientKey: CLIENT,
      }),
    ).toEqual({ ok: false, reason: "notAllowed" });
  });

  test("only an active staff member of the request's department can be chosen", async () => {
    const { admin, outsider, otherAdmin, student, it, request } = await setup();
    const leaver = await makeStaff(db, it.department.id);
    await db.user.update({ where: { id: leaver.id }, data: { isActive: false } });
    const before = await stateOf(request.id);
    for (const wrong of [outsider.id, otherAdmin.id, student.id, leaver.id, "no-such-user"]) {
      expect(await assign(admin, request.requestNumber, wrong), wrong).toEqual({
        ok: false,
        reason: "invalid",
        error: "Choose an active staff member of IT Services.",
      });
    }
    expect(await stateOf(request.id)).toEqual(before);
  });

  test("giving it to the person who already has it is refused, not repeated", async () => {
    const { admin, staff, request } = await setup();
    await assign(admin, request.requestNumber, staff.id);
    const before = await stateOf(request.id);
    // The page knew it was theirs already (expected = staff): nothing to change.
    expect(await assign(admin, request.requestNumber, staff.id, staff.id)).toEqual({
      ok: false,
      reason: "invalid",
      error: "It’s already assigned to them.",
    });
    expect(await stateOf(request.id)).toEqual(before);
  });

  test("students and staff can't assign, even requests they can see", async () => {
    const { staff, colleague, student, request } = await setup();
    const before = await stateOf(request.id);
    expect(await assign(staff, request.requestNumber, colleague.id)).toEqual({
      ok: false,
      reason: "notAllowed",
    });
    expect(await assign(student, request.requestNumber, staff.id)).toEqual({
      ok: false,
      reason: "notAllowed",
    });
    const stranger = await makeStudent(db);
    expect(await assign(stranger, request.requestNumber, staff.id)).toEqual({
      ok: false,
      reason: "notFound",
    });
    expect(await stateOf(request.id)).toEqual(before);
  });

  test("a completed or rejected request can't be reassigned", async () => {
    const { admin, staff, colleague, request } = await setup();
    await moveRequest(db, request.id, { admin: admin.id, assignTo: staff.id, status: "COMPLETED" });
    expect(await assign(admin, request.requestNumber, colleague.id, staff.id)).toEqual({
      ok: false,
      reason: "notAllowed",
    });
    const other = await makeRequest(
      db,
      (await makeStudent(db)).id,
      (await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).serviceId,
    );
    await moveRequest(db, other.id, { admin: admin.id, status: "REJECTED" });
    expect(await assign(admin, other.requestNumber, staff.id)).toEqual({
      ok: false,
      reason: "notAllowed",
    });
  });

  test("a deactivated admin's open session can't assign", async () => {
    const { admin, staff, request } = await setup();
    await db.user.update({ where: { id: admin.id }, data: { isActive: false } });
    expect(await assign(admin, request.requestNumber, staff.id)).toEqual({
      ok: false,
      reason: "notAllowed",
    });
    expect((await stateOf(request.id)).assignedStaffId).toBeNull();
  });

  test("a page that saw a different assignee gets a conflict and changes nothing", async () => {
    const { admin, staff, colleague, request } = await setup();
    await assign(admin, request.requestNumber, staff.id);
    const before = await stateOf(request.id);
    // This page still showed it as unassigned.
    expect(await assign(admin, request.requestNumber, colleague.id, null)).toEqual({
      ok: false,
      reason: "conflict",
    });
    expect(await stateOf(request.id)).toEqual(before);
  });

  test("a double click assigns once, and the second press reports it done", async () => {
    const { admin, staff, request } = await setup();
    const [a, b] = await Promise.all([
      assign(admin, request.requestNumber, staff.id),
      assign(admin, request.requestNumber, staff.id),
    ]);
    expect([a, b]).toEqual(
      expect.arrayContaining([
        { ok: true, duplicate: false },
        { ok: true, duplicate: true },
      ]),
    );
    expect((await stateOf(request.id)).kinds.filter((k) => k === "ASSIGNED")).toHaveLength(1);
    expect(ASSIGN_REPEAT_WINDOW_MS).toBeGreaterThan(0);
  });

  test("two admins assigning different staff at once: exactly one wins", async () => {
    const { admin, otherAdmin, staff, colleague, request } = await setup();
    const results = await Promise.all([
      assign(admin, request.requestNumber, staff.id),
      assign(otherAdmin, request.requestNumber, colleague.id),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "conflict" }]);
    const after = await stateOf(request.id);
    expect(after.kinds.filter((k) => k === "ASSIGNED")).toHaveLength(1);
    expect(after.notifications).toBe(2);
    expect(after.audits).toBe(1);
  });

  test("a reassignment racing the assignee's status change leaves a consistent request", async () => {
    const { admin, staff, colleague, request } = await setup();
    await moveRequest(db, request.id, { admin: admin.id, assignTo: staff.id });
    const [moved, completed] = await Promise.all([
      assign(admin, request.requestNumber, colleague.id, staff.id),
      changeRequestStatus(db, {
        actor: actorOf(staff),
        requestNumber: request.requestNumber,
        expected: "PENDING",
        to: "REJECTED",
        reason: "Not ours to handle.",
        clientKey: CLIENT,
      }),
    ]);
    const after = await stateOf(request.id);
    if (moved.ok) {
      expect(completed.ok).toBe(false);
      expect(after).toMatchObject({ assignedStaffId: colleague.id, status: "PENDING" });
    } else {
      expect(completed).toEqual({ ok: true, duplicate: false });
      expect(after).toMatchObject({ assignedStaffId: staff.id, status: "REJECTED" });
      expect(moved).toEqual({ ok: false, reason: "notAllowed" });
    }
  });

  test("a failure part-way through leaves nothing behind", async () => {
    const { admin, staff, request } = await setup();
    const before = await stateOf(request.id);
    await expect(
      assignRequestTo(
        db,
        {
          actor: actorOf(admin),
          requestNumber: request.requestNumber,
          staffId: staff.id,
          expectedAssigneeId: null,
          clientKey: CLIENT,
        },
        async () => {
          throw new Error("disk full");
        },
      ),
    ).rejects.toThrow("disk full");
    expect(await stateOf(request.id)).toEqual(before);
  });

  test("a malformed or unknown number is not found", async () => {
    const { admin, staff } = await setup();
    expect(await assign(admin, "REQ-1", staff.id)).toEqual({ ok: false, reason: "notFound" });
    expect(await assign(admin, "REQ-2026-999999", staff.id)).toEqual({
      ok: false,
      reason: "notFound",
    });
  });

  describe("who can be chosen", () => {
    test("active staff of the request's department, with their open requests, by name", async () => {
      const { admin, it, staff, colleague, student, request } = await setup();
      const leaver = await makeStaff(db, it.department.id);
      await db.user.update({ where: { id: leaver.id }, data: { isActive: false } });
      const second = await makeRequest(db, student.id, it.service.id);
      await moveRequest(db, second.id, {
        admin: admin.id,
        assignTo: staff.id,
        status: "IN_PROGRESS",
      });
      const done = await makeRequest(db, student.id, it.service.id);
      await moveRequest(db, done.id, { admin: admin.id, assignTo: staff.id, status: "COMPLETED" });
      const list = await assignableStaff(db, actorOf(admin), request.requestNumber);
      expect(list).toEqual(
        [
          { id: staff.id, fullName: staff.fullName, openRequests: 1 },
          { id: colleague.id, fullName: colleague.fullName, openRequests: 0 },
        ].sort((a, b) => a.fullName.localeCompare(b.fullName)),
      );
    });

    test("nobody but an admin gets the list", async () => {
      const { staff, student, request } = await setup();
      expect(await assignableStaff(db, actorOf(staff), request.requestNumber)).toEqual([]);
      expect(await assignableStaff(db, actorOf(student), request.requestNumber)).toEqual([]);
    });
  });
});
