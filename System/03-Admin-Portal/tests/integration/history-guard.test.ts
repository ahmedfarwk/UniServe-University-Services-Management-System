import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";

import {
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

/**
 * Every change of a Request's status or assignee is recorded in its timeline, and every
 * timeline row records a change that really happened: the database refuses, at commit, a
 * transaction that breaks either half (design §5, B7 hardening).
 */
describe.skipIf(!hasTestDatabase)("the timeline matches the request, at commit", () => {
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

  async function setup() {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const staff = await makeStaff(db, it.department.id);
    const admin = await makeAdmin(db);
    const request = await makeRequest(db, student.id, it.service.id);
    return { it, student, staff, admin, request };
  }

  test("a request created without its creation row is refused", async () => {
    const { it, student } = await setup();
    await expect(
      db.serviceRequest.create({
        data: {
          title: "Socket is loose",
          description: "The socket by the door is loose.",
          studentId: student.id,
          serviceId: it.service.id,
        },
      }),
    ).rejects.toThrow(/recorded in its timeline/);
  });

  test("a request is created unassigned: an assignee at creation is refused", async () => {
    const { it, student, staff } = await setup();
    await expect(
      db.$transaction(async (tx) => {
        const created = await tx.serviceRequest.create({
          data: {
            title: "Socket is loose",
            description: "The socket by the door is loose.",
            studentId: student.id,
            serviceId: it.service.id,
            assignedStaffId: staff.id,
          },
        });
        await tx.requestStatusHistory.create({
          data: {
            requestId: created.id,
            kind: "CREATED",
            newStatus: "PENDING",
            changedById: student.id,
          },
        });
      }),
    ).rejects.toThrow(/created unassigned/);
  });

  test("the fixture's request, created with its row, is accepted", async () => {
    const { request } = await setup();
    const rows = await db.requestStatusHistory.findMany({ where: { requestId: request.id } });
    expect(rows.map((r) => r.kind)).toEqual(["CREATED"]);
  });

  test("an assignment without its timeline row is refused", async () => {
    const { request, staff } = await setup();
    await expect(
      db.serviceRequest.update({ where: { id: request.id }, data: { assignedStaffId: staff.id } }),
    ).rejects.toThrow(/recorded in its timeline/);
    const after = await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(after.assignedStaffId).toBeNull();
  });

  test("an assignment recorded for someone else is refused", async () => {
    const { it, request, staff, admin } = await setup();
    const other = await makeStaff(db, it.department.id);
    await expect(
      db.$transaction([
        db.serviceRequest.update({
          where: { id: request.id },
          data: { assignedStaffId: staff.id },
        }),
        db.requestStatusHistory.create({
          data: {
            requestId: request.id,
            kind: "ASSIGNED",
            assignedToId: other.id,
            changedById: admin.id,
          },
        }),
      ]),
    ).rejects.toThrow(/recorded in its timeline/);
  });

  test("an unassignment needs an UNASSIGNED row", async () => {
    const { request, staff, admin } = await setup();
    await db.$transaction([
      db.serviceRequest.update({ where: { id: request.id }, data: { assignedStaffId: staff.id } }),
      db.requestStatusHistory.create({
        data: {
          requestId: request.id,
          kind: "ASSIGNED",
          assignedToId: staff.id,
          changedById: admin.id,
        },
      }),
    ]);
    await expect(
      db.serviceRequest.update({ where: { id: request.id }, data: { assignedStaffId: null } }),
    ).rejects.toThrow(/recorded in its timeline/);
    await db.$transaction([
      db.serviceRequest.update({ where: { id: request.id }, data: { assignedStaffId: null } }),
      db.requestStatusHistory.create({
        data: { requestId: request.id, kind: "UNASSIGNED", changedById: admin.id },
      }),
    ]);
  });

  test("a status change without its timeline row is refused", async () => {
    const { request } = await setup();
    await expect(
      db.serviceRequest.update({
        where: { id: request.id },
        data: { status: "REJECTED", rejectionReason: "Not ours to handle." },
      }),
    ).rejects.toThrow(/recorded in its timeline/);
  });

  test("a status row for a different move is refused", async () => {
    const { request, admin, staff } = await setup();
    await db.$transaction([
      db.serviceRequest.update({ where: { id: request.id }, data: { assignedStaffId: staff.id } }),
      db.requestStatusHistory.create({
        data: {
          requestId: request.id,
          kind: "ASSIGNED",
          assignedToId: staff.id,
          changedById: admin.id,
        },
      }),
    ]);
    await expect(
      db.$transaction([
        db.serviceRequest.update({
          where: { id: request.id },
          data: { status: "REJECTED", rejectionReason: "Not ours to handle." },
        }),
        db.requestStatusHistory.create({
          data: {
            requestId: request.id,
            kind: "STATUS_CHANGED",
            oldStatus: "PENDING",
            newStatus: "IN_PROGRESS",
            changedById: admin.id,
          },
        }),
      ]),
    ).rejects.toThrow(/recorded in its timeline/);
  });

  test("a timeline row with no change behind it is refused", async () => {
    const { request, admin, staff } = await setup();
    await expect(
      db.requestStatusHistory.create({
        data: {
          requestId: request.id,
          kind: "ASSIGNED",
          assignedToId: staff.id,
          changedById: admin.id,
        },
      }),
    ).rejects.toThrow(/records a change/);
    await expect(
      db.requestStatusHistory.create({
        data: {
          requestId: request.id,
          kind: "STATUS_CHANGED",
          oldStatus: "PENDING",
          newStatus: "REJECTED",
          changedById: admin.id,
          note: "Not ours to handle.",
        },
      }),
    ).rejects.toThrow(/records a change/);
  });

  test("a second creation row is refused", async () => {
    const { request, student } = await setup();
    await expect(
      db.requestStatusHistory.create({
        data: {
          requestId: request.id,
          kind: "CREATED",
          newStatus: "PENDING",
          changedById: student.id,
        },
      }),
    ).rejects.toThrow(/Unique constraint/);
  });

  test("other updates, like the title's timestamp, need no row", async () => {
    const { request } = await setup();
    await db.serviceRequest.update({ where: { id: request.id }, data: { updatedAt: new Date() } });
  });

  describe("savepoints (B8: the B7 limitation, closed)", () => {
    test("a change and its row written inside a released savepoint are accepted", async () => {
      const { request, staff, admin } = await setup();
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SAVEPOINT step`;
        await tx.serviceRequest.update({
          where: { id: request.id },
          data: { assignedStaffId: staff.id },
        });
        await tx.requestStatusHistory.create({
          data: {
            requestId: request.id,
            kind: "ASSIGNED",
            assignedToId: staff.id,
            changedById: admin.id,
          },
        });
        await tx.$executeRaw`RELEASE SAVEPOINT step`;
      });
      const after = await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } });
      expect(after.assignedStaffId).toBe(staff.id);
    });

    test("a row rolled back to a savepoint doesn't count for the change", async () => {
      const { request, staff, admin } = await setup();
      await expect(
        db.$transaction(async (tx) => {
          await tx.serviceRequest.update({
            where: { id: request.id },
            data: { assignedStaffId: staff.id },
          });
          await tx.$executeRaw`SAVEPOINT step`;
          await tx.requestStatusHistory.create({
            data: {
              requestId: request.id,
              kind: "ASSIGNED",
              assignedToId: staff.id,
              changedById: admin.id,
            },
          });
          await tx.$executeRaw`ROLLBACK TO SAVEPOINT step`;
        }),
      ).rejects.toThrow(/recorded in its timeline/);
    });

    test("a change rolled back to a savepoint can't vouch for a row", async () => {
      const { request, staff, admin } = await setup();
      await expect(
        db.$transaction(async (tx) => {
          await tx.$executeRaw`SAVEPOINT step`;
          await tx.serviceRequest.update({
            where: { id: request.id },
            data: { assignedStaffId: staff.id },
          });
          await tx.$executeRaw`ROLLBACK TO SAVEPOINT step`;
          await tx.requestStatusHistory.create({
            data: {
              requestId: request.id,
              kind: "ASSIGNED",
              assignedToId: staff.id,
              changedById: admin.id,
            },
          });
        }),
      ).rejects.toThrow(/records a change/);
    });
  });
});
