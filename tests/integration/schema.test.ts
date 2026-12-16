import { afterAll, beforeEach, describe, expect, test } from "vitest";

import {
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
  makeStudentRecord,
  moveRequest,
  PLACEHOLDER_HASH,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

/**
 * Integrity rules the database itself enforces (design §5), so a bug in the
 * app can't store inconsistent data. Runs against uniserve_test only.
 */
describe.skipIf(!hasTestDatabase)("database integrity", () => {
  const db = hasTestDatabase ? createTestClient() : (undefined as never);

  beforeEach(async () => {
    await resetTables(db);
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  describe("no email anywhere", () => {
    test("no table has an email column", async () => {
      const rows = await db.$queryRaw<{ column_name: string }[]>`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name ILIKE '%mail%'`;
      expect(rows).toEqual([]);
    });
  });

  describe("users and roles", () => {
    test("a student needs a student code and no username", async () => {
      const record = await makeStudentRecord(db);
      await expect(
        db.user.create({
          data: {
            role: "STUDENT",
            fullName: "X",
            studentCode: record.studentCode,
            username: "someone",
            passwordHash: PLACEHOLDER_HASH,
          },
        }),
      ).rejects.toThrow(/User_role_identity_check/);
      await expect(
        db.user.create({
          data: { role: "STUDENT", fullName: "X", passwordHash: PLACEHOLDER_HASH },
        }),
      ).rejects.toThrow(/User_role_identity_check/);
    });

    test("staff need a username and a department; admins have no department", async () => {
      const { department } = await makeDepartment(db);
      await expect(
        db.user.create({
          data: {
            role: "STAFF",
            fullName: "X",
            username: "no.dept",
            passwordHash: PLACEHOLDER_HASH,
          },
        }),
      ).rejects.toThrow(/User_staff_department_check/);
      await expect(
        db.user.create({
          data: {
            role: "ADMIN",
            fullName: "X",
            username: "admin.dept",
            departmentId: department.id,
            passwordHash: PLACEHOLDER_HASH,
          },
        }),
      ).rejects.toThrow(/User_staff_department_check/);
      await expect(
        db.user.create({
          data: {
            role: "ADMIN",
            fullName: "X",
            username: "admin.emp",
            employeeId: "EMP-1",
            passwordHash: PLACEHOLDER_HASH,
          },
        }),
      ).rejects.toThrow(/User_employee_id_check/);
    });

    test("usernames are lower-case letters, digits, dots, underscores and hyphens, 3 to 32 long", async () => {
      for (const username of ["Admin", "ab", "has space", "a".repeat(33), "bad!name"]) {
        await expect(
          db.user.create({
            data: { role: "ADMIN", fullName: "X", username, passwordHash: PLACEHOLDER_HASH },
          }),
        ).rejects.toThrow(/User_username_format_check/);
      }
      await expect(
        db.user.create({
          data: {
            role: "ADMIN",
            fullName: "X",
            username: "it_lead-2.b",
            passwordHash: PLACEHOLDER_HASH,
          },
        }),
      ).resolves.toBeTruthy();
    });

    test("student codes must be upper-case letters and digits, 4 to 20 long", async () => {
      for (const studentCode of ["abc123", "123", " 20231001", "2023-1001"]) {
        await expect(
          db.studentRecord.create({ data: { studentCode, fullName: "X" } }),
        ).rejects.toThrow(/StudentRecord_code_format_check/);
      }
    });

    test("a student account must match an existing student record", async () => {
      await expect(
        db.user.create({
          data: {
            role: "STUDENT",
            fullName: "X",
            studentCode: "99999999",
            passwordHash: PLACEHOLDER_HASH,
          },
        }),
      ).rejects.toThrow(/Foreign key|foreign key/);
    });

    test("one account per student code and per username", async () => {
      const student = await makeStudent(db);
      await expect(
        db.user.create({
          data: {
            role: "STUDENT",
            fullName: "X",
            studentCode: student.studentCode,
            passwordHash: PLACEHOLDER_HASH,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
      const admin = await makeAdmin(db);
      await expect(
        db.user.create({
          data: {
            role: "ADMIN",
            fullName: "Y",
            username: admin.username,
            passwordHash: PLACEHOLDER_HASH,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    test("two registrations for the same code at the same moment: exactly one succeeds", async () => {
      const record = await makeStudentRecord(db);
      const attempts = await Promise.allSettled(
        Array.from({ length: 5 }, () =>
          db.user.create({
            data: {
              role: "STUDENT",
              fullName: record.fullName,
              studentCode: record.studentCode,
              passwordHash: PLACEHOLDER_HASH,
            },
          }),
        ),
      );
      expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
      expect(await db.user.count({ where: { studentCode: record.studentCode } })).toBe(1);
    });

    test("a staff member's department and a student's role and code can't be edited", async () => {
      const a = await makeDepartment(db);
      const b = await makeDepartment(db);
      const staff = await makeStaff(db, a.department.id);
      await expect(
        db.user.update({ where: { id: staff.id }, data: { departmentId: b.department.id } }),
      ).rejects.toThrow(/department can't change/);
      // Promotion to Admin clears the department, which is allowed (design §6.7).
      await expect(
        db.user.update({
          where: { id: staff.id },
          data: { role: "ADMIN", departmentId: null, employeeId: null },
        }),
      ).resolves.toMatchObject({ role: "ADMIN" });
      const student = await makeStudent(db);
      const other = await makeStudentRecord(db);
      await expect(
        db.user.update({ where: { id: student.id }, data: { studentCode: other.studentCode } }),
      ).rejects.toThrow(/role and student code can't change/);
    });

    test("staff holding open requests can't be promoted or deactivated until they are unassigned", async () => {
      const { department, service } = await makeDepartment(db);
      const staff = await makeStaff(db, department.id);
      const student = await makeStudent(db);
      const request = await makeRequest(db, student.id, service.id);
      const admin = await makeAdmin(db);
      await moveRequest(db, request.id, { admin: admin.id, assignTo: staff.id });

      await expect(
        db.user.update({ where: { id: staff.id }, data: { isActive: false } }),
      ).rejects.toThrow(/unassign their open requests first/);
      await expect(
        db.user.update({
          where: { id: staff.id },
          data: { role: "ADMIN", departmentId: null, employeeId: null },
        }),
      ).rejects.toThrow(/unassign their open requests first/);

      // Design §6.3: unassign in the same transaction, then the change goes through.
      await db.$transaction([
        db.serviceRequest.update({ where: { id: request.id }, data: { assignedStaffId: null } }),
        db.requestStatusHistory.create({
          data: { requestId: request.id, kind: "UNASSIGNED", changedById: admin.id },
        }),
        db.user.update({ where: { id: staff.id }, data: { isActive: false } }),
      ]);
      expect((await db.user.findUniqueOrThrow({ where: { id: staff.id } })).isActive).toBe(false);
    });

    test("users and services are deactivated, never deleted", async () => {
      const admin = await makeAdmin(db);
      const { service } = await makeDepartment(db);
      await expect(db.user.delete({ where: { id: admin.id } })).rejects.toThrow(/never deleted/);
      await expect(db.service.delete({ where: { id: service.id } })).rejects.toThrow(
        /never deleted/,
      );
    });

    test("a student record with an account can't be deleted", async () => {
      const student = await makeStudent(db);
      await expect(
        db.studentRecord.delete({ where: { studentCode: student.studentCode! } }),
      ).rejects.toThrow();
    });

    test("a session must expire after it was created", async () => {
      const student = await makeStudent(db);
      await expect(
        db.session.create({
          data: { id: "a".repeat(64), userId: student.id, expiresAt: new Date(Date.now() - 1000) },
        }),
      ).rejects.toThrow(/Session_expiry_check/);
    });

    test("sign-in attempts store a known kind and at most 64 characters of identifier", async () => {
      await expect(
        db.loginAttempt.create({ data: { kind: "OTHER", identifier: "x", clientKey: "local" } }),
      ).rejects.toThrow(/LoginAttempt_kind_check/);
      await expect(
        db.loginAttempt.create({
          data: { kind: "SIGN_IN", identifier: "x".repeat(65), clientKey: "local" },
        }),
      ).rejects.toThrow(/LoginAttempt_identifier_check/);
    });
  });

  describe("catalogue", () => {
    test("department names and service names within a category are unique", async () => {
      const { department, category, service } = await makeDepartment(db, "IT");
      await expect(db.department.create({ data: { name: department.name } })).rejects.toMatchObject(
        {
          code: "P2002",
        },
      );
      await expect(
        db.service.create({
          data: { name: service.name, description: "Again.", categoryId: category.id },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    test("a department can handle several service categories", async () => {
      const { department } = await makeDepartment(db);
      await db.serviceCategory.create({
        data: { name: "Second category", departmentId: department.id },
      });
      expect(await db.serviceCategory.count({ where: { departmentId: department.id } })).toBe(2);
    });

    test("a service's category is fixed once it has a request", async () => {
      const a = await makeDepartment(db);
      const b = await makeDepartment(db);
      // Allowed while the service has no requests.
      await db.service.update({
        where: { id: a.locationService.id },
        data: { categoryId: b.category.id },
      });
      const student = await makeStudent(db);
      await makeRequest(db, student.id, a.service.id);
      await expect(
        db.service.update({ where: { id: a.service.id }, data: { categoryId: b.category.id } }),
      ).rejects.toThrow(/category can't change/);
    });
  });

  describe("requests", () => {
    test("request numbers follow REQ-<year>-<6 digits> and stay unique under 30 parallel submissions", async () => {
      const { service } = await makeDepartment(db);
      const student = await makeStudent(db);
      const created = await Promise.all(
        Array.from({ length: 30 }, () => makeRequest(db, student.id, service.id)),
      );
      const numbers = created.map((r) => r.requestNumber);
      const year = new Date().getFullYear();
      for (const n of numbers) expect(n).toMatch(new RegExp(`^REQ-${year}-\\d{6}$`));
      expect(new Set(numbers).size).toBe(30);
    });

    test("a request number can't be changed or typed in a wrong format", async () => {
      const { service } = await makeDepartment(db);
      const student = await makeStudent(db);
      const request = await makeRequest(db, student.id, service.id);
      await expect(
        db.serviceRequest.update({
          where: { id: request.id },
          data: { requestNumber: "REQ-2020-000001" },
        }),
      ).rejects.toThrow(/request number can't change/);
      await expect(
        db.serviceRequest.create({
          data: {
            requestNumber: "R-1",
            title: "Valid title",
            description: "A valid description.",
            studentId: student.id,
            serviceId: service.id,
          },
        }),
      ).rejects.toThrow(/ServiceRequest_number_format_check/);
    });

    test("title, description and location lengths are enforced", async () => {
      const { service, locationService } = await makeDepartment(db);
      const student = await makeStudent(db);
      const base = { studentId: student.id, serviceId: service.id };
      await expect(
        db.serviceRequest.create({
          data: { ...base, title: "ab", description: "Long enough text." },
        }),
      ).rejects.toThrow(/ServiceRequest_title_check/);
      await expect(
        db.serviceRequest.create({ data: { ...base, title: "Valid title", description: "short" } }),
      ).rejects.toThrow(/ServiceRequest_description_check/);
      await expect(
        makeRequest(db, student.id, locationService.id, { location: "x".repeat(121) }),
      ).rejects.toThrow(/ServiceRequest_location_check/);
    });

    test("a service that needs a location can't be requested without one", async () => {
      const { locationService } = await makeDepartment(db);
      const student = await makeStudent(db);
      await expect(makeRequest(db, student.id, locationService.id)).rejects.toThrow(
        /needs a location/,
      );
      await expect(
        makeRequest(db, student.id, locationService.id, { location: "  " }),
      ).rejects.toThrow(/needs a location/);
      await expect(
        makeRequest(db, student.id, locationService.id, { location: "Building B, room 204" }),
      ).resolves.toBeTruthy();
    });

    test("only active students can submit, and only for active services", async () => {
      const { service, department } = await makeDepartment(db);
      const staff = await makeStaff(db, department.id);
      await expect(makeRequest(db, staff.id, service.id)).rejects.toThrow(/only students/);
      const student = await makeStudent(db);
      await db.service.update({ where: { id: service.id }, data: { isActive: false } });
      await expect(makeRequest(db, student.id, service.id)).rejects.toThrow(
        /service is not available/,
      );
    });

    test("a request can be assigned only to a staff member of its department", async () => {
      const it = await makeDepartment(db, "IT");
      const affairs = await makeDepartment(db, "Affairs");
      const student = await makeStudent(db);
      const admin = await makeAdmin(db);
      const otherStaff = await makeStaff(db, affairs.department.id);
      const itStaff = await makeStaff(db, it.department.id);
      const request = await makeRequest(db, student.id, it.service.id);
      for (const wrong of [admin.id, otherStaff.id, student.id]) {
        await expect(
          db.serviceRequest.update({ where: { id: request.id }, data: { assignedStaffId: wrong } }),
        ).rejects.toThrow(/staff member of the request's department/);
      }
      await expect(
        db.$transaction([
          db.serviceRequest.update({
            where: { id: request.id },
            data: { assignedStaffId: itStaff.id },
          }),
          db.requestStatusHistory.create({
            data: {
              requestId: request.id,
              kind: "ASSIGNED",
              assignedToId: itStaff.id,
              changedById: admin.id,
            },
          }),
        ]),
      ).resolves.toBeTruthy();
    });

    test("status changes follow the allowed transitions; Completed and Rejected are final", async () => {
      const { service, department } = await makeDepartment(db);
      const student = await makeStudent(db);
      const staff = await makeStaff(db, department.id);
      const admin = await makeAdmin(db);
      const request = await makeRequest(db, student.id, service.id);
      // A refused move fails at once; an allowed one is written with its timeline row.
      const move = (status: "IN_PROGRESS" | "COMPLETED") =>
        moveRequest(db, request.id, { admin: admin.id, status }).then(() => true);
      const setStatus = (
        status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "REJECTED",
        rejectionReason?: string,
      ) =>
        db.serviceRequest.update({ where: { id: request.id }, data: { status, rejectionReason } });

      await expect(setStatus("COMPLETED")).rejects.toThrow(/PENDING to COMPLETED is not allowed/);
      await expect(setStatus("IN_PROGRESS")).rejects.toThrow(/needs an assigned staff member/);
      await moveRequest(db, request.id, { admin: admin.id, assignTo: staff.id });
      await expect(move("IN_PROGRESS")).resolves.toBe(true);
      await expect(setStatus("PENDING")).rejects.toThrow(/IN_PROGRESS to PENDING is not allowed/);
      await expect(move("COMPLETED")).resolves.toBe(true);
      await expect(setStatus("REJECTED", "Changed my mind about it")).rejects.toThrow(
        /COMPLETED to REJECTED is not allowed/,
      );
      await expect(
        db.serviceRequest.update({ where: { id: request.id }, data: { assignedStaffId: null } }),
      ).rejects.toThrow(/final request/);
    });

    test("Rejected needs a reason of 5 to 500 characters, and only Rejected has one", async () => {
      const { service } = await makeDepartment(db);
      const student = await makeStudent(db);
      const request = await makeRequest(db, student.id, service.id);
      await expect(
        db.serviceRequest.update({ where: { id: request.id }, data: { status: "REJECTED" } }),
      ).rejects.toThrow(/ServiceRequest_rejection_check/);
      await expect(
        db.serviceRequest.update({
          where: { id: request.id },
          data: { rejectionReason: "Too early" },
        }),
      ).rejects.toThrow(/ServiceRequest_rejection_check/);
      await expect(
        db.serviceRequest.update({
          where: { id: request.id },
          data: { status: "REJECTED", rejectionReason: "No" },
        }),
      ).rejects.toThrow(/ServiceRequest_rejection_check/);
      const admin = await makeAdmin(db);
      await moveRequest(db, request.id, {
        admin: admin.id,
        status: "REJECTED",
        reason: "Duplicate of an earlier request.",
      });
      expect(
        (await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).status,
      ).toBe("REJECTED");
    });

    test("two people changing the same status at once: the second sees the conflict", async () => {
      const { service } = await makeDepartment(db);
      const student = await makeStudent(db);
      const request = await makeRequest(db, student.id, service.id);
      const admin = await makeAdmin(db);
      // Both saw PENDING; each update is conditional on that status (design §6.1).
      const [a, b] = await Promise.all(
        ["Duplicate of request one.", "Out of scope for this team."].map((rejectionReason) =>
          db.$transaction(async (tx) => {
            const { count } = await tx.serviceRequest.updateMany({
              where: { id: request.id, status: "PENDING" },
              data: { status: "REJECTED", rejectionReason },
            });
            if (count === 1) {
              await tx.requestStatusHistory.create({
                data: {
                  requestId: request.id,
                  kind: "STATUS_CHANGED",
                  oldStatus: "PENDING",
                  newStatus: "REJECTED",
                  changedById: admin.id,
                  note: rejectionReason,
                },
              });
            }
            return count;
          }),
        ),
      );
      expect([a, b].sort()).toEqual([0, 1]);
    });

    test("requests, history, comments and audit events can never be deleted", async () => {
      const { service } = await makeDepartment(db);
      const student = await makeStudent(db);
      const request = await makeRequest(db, student.id, service.id);
      await db.comment.create({
        data: { requestId: request.id, authorId: student.id, content: "Any update?" },
      });
      await db.auditEvent.create({ data: { action: "TEST", clientKey: "local" } });
      await expect(db.serviceRequest.delete({ where: { id: request.id } })).rejects.toThrow(
        /never deleted/,
      );
      await expect(db.requestStatusHistory.deleteMany()).rejects.toThrow(/never deleted/);
      await expect(db.comment.deleteMany()).rejects.toThrow(/never deleted/);
      await expect(db.auditEvent.deleteMany()).rejects.toThrow(/never deleted/);
    });
  });

  describe("timeline, comments and notifications", () => {
    test("each timeline row has the shape of its kind", async () => {
      const { service, department } = await makeDepartment(db);
      const student = await makeStudent(db);
      const staff = await makeStaff(db, department.id);
      const admin = await makeAdmin(db);
      const request = await makeRequest(db, student.id, service.id);
      // Each row by someone allowed to record it (the actor guard has tests of its own), so
      // only its shape is under test here.
      const row = (data: { kind: string } & Record<string, unknown>) =>
        db.requestStatusHistory.create({
          data: {
            requestId: request.id,
            changedById: data.kind === "CREATED" ? student.id : admin.id,
            ...data,
          } as never,
        });

      await expect(row({ kind: "CREATED", newStatus: "IN_PROGRESS" })).rejects.toThrow(
        /RequestStatusHistory_shape_check/,
      );
      await expect(row({ kind: "ASSIGNED" })).rejects.toThrow(/RequestStatusHistory_shape_check/);
      await expect(row({ kind: "UNASSIGNED", assignedToId: staff.id })).rejects.toThrow(
        /RequestStatusHistory_shape_check/,
      );
      await expect(
        row({ kind: "STATUS_CHANGED", oldStatus: "COMPLETED", newStatus: "PENDING" }),
      ).rejects.toThrow(/RequestStatusHistory_shape_check/);
      // The well-shaped rows, each with the change it records (the fixture wrote CREATED).
      const update = (data: { assignedStaffId?: string | null; status?: "IN_PROGRESS" }) =>
        db.serviceRequest.update({ where: { id: request.id }, data });
      await expect(
        db.$transaction([
          update({ assignedStaffId: staff.id }),
          row({ kind: "ASSIGNED", assignedToId: staff.id }),
        ]),
      ).resolves.toBeTruthy();
      await expect(
        db.$transaction([
          update({ status: "IN_PROGRESS" }),
          row({ kind: "STATUS_CHANGED", oldStatus: "PENDING", newStatus: "IN_PROGRESS" }),
        ]),
      ).resolves.toBeTruthy();
      await expect(
        db.$transaction([update({ assignedStaffId: null }), row({ kind: "UNASSIGNED" })]),
      ).resolves.toBeTruthy();
      const kinds = await db.requestStatusHistory.findMany({
        where: { requestId: request.id },
        orderBy: { id: "asc" },
      });
      expect(kinds.map((k) => k.kind)).toEqual([
        "CREATED",
        "ASSIGNED",
        "STATUS_CHANGED",
        "UNASSIGNED",
      ]);
    });

    test("comments are 1 to 1000 characters and can't be added to a final request", async () => {
      const { service } = await makeDepartment(db);
      const student = await makeStudent(db);
      const request = await makeRequest(db, student.id, service.id);
      const comment = (content: string) =>
        db.comment.create({ data: { requestId: request.id, authorId: student.id, content } });
      await expect(comment("   ")).rejects.toThrow(/Comment_content_check/);
      await expect(comment("x".repeat(1001))).rejects.toThrow(/Comment_content_check/);
      await expect(comment("Is there any news?")).resolves.toBeTruthy();
      const admin = await makeAdmin(db);
      await moveRequest(db, request.id, {
        admin: admin.id,
        status: "REJECTED",
        reason: "Duplicate of an earlier request.",
      });
      await expect(comment("Why was it rejected?")).rejects.toThrow(/final request/);
    });

    test("admins don't receive notifications", async () => {
      const { service } = await makeDepartment(db);
      const student = await makeStudent(db);
      const admin = await makeAdmin(db);
      const request = await makeRequest(db, student.id, service.id);
      await expect(
        db.notification.create({
          data: { userId: admin.id, requestId: request.id, message: "Hello" },
        }),
      ).rejects.toThrow(/admins don't receive notifications/);
      await expect(
        db.notification.create({
          data: { userId: student.id, requestId: request.id, message: "" },
        }),
      ).rejects.toThrow(/Notification_message_check/);
    });
  });
});
