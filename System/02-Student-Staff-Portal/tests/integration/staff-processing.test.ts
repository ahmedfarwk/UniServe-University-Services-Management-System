import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient, RequestStatus } from "@/generated/prisma/client";
import { addComment } from "@/features/comments/add-comment";
import {
  countUnread,
  listNotifications,
  markAllRead,
} from "@/features/notifications/notifications";
import { notify } from "@/features/notifications/notify";
import { changeRequestStatus, validateRejectionReason } from "@/features/requests/change-status";
import { canOpenRequest, getRequestFor } from "@/features/requests/request-details";

import {
  actorOf,
  assignRequest,
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const CLIENT = "local";
const REASON = "This belongs to the faculty council.";

describe.skipIf(!hasTestDatabase)("staff processing against PostgreSQL", () => {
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
   * IT Services with two staff members (one assigned), Facilities with one, an admin and a
   * student whose request starts Pending and assigned to `staff`.
   */
  async function setup({ assigned = true }: { assigned?: boolean } = {}) {
    const it = await makeDepartment(db, "IT Services");
    const facilities = await makeDepartment(db, "Facilities");
    const student = await makeStudent(db);
    const staff = await makeStaff(db, it.department.id);
    const colleague = await makeStaff(db, it.department.id);
    const outsider = await makeStaff(db, facilities.department.id);
    const admin = await makeAdmin(db);
    const request = await makeRequest(db, student.id, it.service.id, {});
    if (assigned) await assignRequest(db, request.id, { by: admin.id, to: staff.id });
    return { it, facilities, student, staff, colleague, outsider, admin, request };
  }

  const change = (
    actor: Parameters<typeof actorOf>[0],
    requestNumber: string,
    expected: RequestStatus,
    to: RequestStatus,
    reason?: string,
  ) =>
    changeRequestStatus(db, {
      actor: actorOf(actor),
      requestNumber,
      expected,
      to,
      reason,
      clientKey: CLIENT,
    });

  describe("who sees a request", () => {
    test("every staff member of the request's department, assigned or not", async () => {
      const { staff, colleague, request } = await setup();
      for (const viewer of [staff, colleague]) {
        expect(await canOpenRequest(db, actorOf(viewer), request.requestNumber)).toBe(true);
        expect((await getRequestFor(db, actorOf(viewer), request.requestNumber))?.title).toBe(
          request.title,
        );
      }
    });

    test("staff of another department get exactly what an unknown number gets", async () => {
      const { outsider, request } = await setup();
      expect(await canOpenRequest(db, actorOf(outsider), request.requestNumber)).toBe(false);
      expect(await getRequestFor(db, actorOf(outsider), request.requestNumber)).toBeNull();
      expect(await getRequestFor(db, actorOf(outsider), "REQ-2026-999999")).toBeNull();
    });

    test("staff see who sent it, and only the assignee is offered the next steps", async () => {
      const { student, staff, colleague, request } = await setup();
      const mine = await getRequestFor(db, actorOf(staff), request.requestNumber);
      expect(mine?.student).toEqual({
        fullName: student.fullName,
        studentCode: student.studentCode,
      });
      expect(mine?.assignedToViewer).toBe(true);
      expect(mine?.statusChoices).toEqual(["IN_PROGRESS", "REJECTED"]);
      expect(mine?.canComment).toBe(true);
      const theirs = await getRequestFor(db, actorOf(colleague), request.requestNumber);
      expect(theirs?.assignedToViewer).toBe(false);
      expect(theirs?.statusChoices).toEqual([]);
      expect(theirs?.commentBlock).toBe("notAssigned");
    });

    test("a student's view offers no status changes", async () => {
      const { student, request } = await setup();
      const own = await getRequestFor(db, actorOf(student), request.requestNumber);
      expect(own?.statusChoices).toEqual([]);
      expect(own?.canComment).toBe(true);
    });

    test("the details never carry account ids, usernames or employee ids", async () => {
      const { staff, admin, request } = await setup();
      const json = JSON.stringify(await getRequestFor(db, actorOf(staff), request.requestNumber));
      for (const secret of [staff.id, admin.id, staff.username!, admin.username!]) {
        expect(json).not.toContain(secret);
      }
      if (staff.employeeId) expect(json).not.toContain(staff.employeeId);
    });
  });

  describe("status changes", () => {
    test("the assignee moves it through the whole lifecycle, with history, notifications and audit", async () => {
      const { student, staff, request } = await setup();
      expect(await change(staff, request.requestNumber, "PENDING", "IN_PROGRESS")).toEqual({
        ok: true,
        duplicate: false,
      });
      expect(await change(staff, request.requestNumber, "IN_PROGRESS", "COMPLETED")).toEqual({
        ok: true,
        duplicate: false,
      });
      const stored = await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } });
      expect(stored.status).toBe("COMPLETED");
      expect(stored.updatedAt.getTime()).toBeGreaterThan(stored.createdAt.getTime());

      const history = await db.requestStatusHistory.findMany({
        where: { requestId: request.id, kind: "STATUS_CHANGED" },
        orderBy: { id: "asc" },
      });
      expect(history.map((h) => [h.oldStatus, h.newStatus, h.changedById])).toEqual([
        ["PENDING", "IN_PROGRESS", staff.id],
        ["IN_PROGRESS", "COMPLETED", staff.id],
      ]);
      const notes = await db.notification.findMany({ orderBy: { id: "asc" } });
      expect(notes.map((n) => n.userId)).toEqual([student.id, student.id]);
      expect(notes[0]!.message).toContain("started work on your request");
      expect(notes[1]!.message).toContain("was completed");
      const audit = await db.auditEvent.findMany({ where: { action: "REQUEST_STATUS_CHANGED" } });
      expect(audit.map((a) => [a.actorId, a.detail])).toEqual([
        [staff.id, `${request.requestNumber} PENDING>IN_PROGRESS`],
        [staff.id, `${request.requestNumber} IN_PROGRESS>COMPLETED`],
      ]);
    });

    test("every move outside the lifecycle is refused and changes nothing", async () => {
      const { staff, request } = await setup();
      const invalid: [RequestStatus, RequestStatus][] = [
        ["PENDING", "PENDING"],
        ["PENDING", "COMPLETED"],
      ];
      for (const [from, to] of invalid) {
        expect(
          await change(staff, request.requestNumber, from, to, REASON),
          `${from}→${to}`,
        ).toEqual({
          ok: false,
          reason: "notAllowed",
        });
      }
      await change(staff, request.requestNumber, "PENDING", "IN_PROGRESS");
      for (const to of ["PENDING", "IN_PROGRESS"] as const) {
        expect(await change(staff, request.requestNumber, "IN_PROGRESS", to)).toEqual({
          ok: false,
          reason: "notAllowed",
        });
      }
      await change(staff, request.requestNumber, "IN_PROGRESS", "COMPLETED");
      for (const to of ["PENDING", "IN_PROGRESS", "REJECTED"] as const) {
        expect(await change(staff, request.requestNumber, "COMPLETED", to, REASON)).toEqual({
          ok: false,
          reason: "notAllowed",
        });
      }
      expect(await db.requestStatusHistory.count({ where: { kind: "STATUS_CHANGED" } })).toBe(2);
    });

    test("rejecting needs a real reason, which the student reads and the history keeps", async () => {
      const { student, staff, request } = await setup();
      for (const reason of [undefined, "", "   ", "no", "​​​​​ok", "x".repeat(501)]) {
        const result = await change(staff, request.requestNumber, "PENDING", "REJECTED", reason);
        expect(result.ok, String(reason)).toBe(false);
        expect(result).toMatchObject({ reason: "invalid" });
      }
      expect(
        (await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).status,
      ).toBe("PENDING");
      expect(
        await change(staff, request.requestNumber, "PENDING", "REJECTED", `  ${REASON}  `),
      ).toEqual({
        ok: true,
        duplicate: false,
      });
      const stored = await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } });
      expect(stored.rejectionReason).toBe(REASON);
      const row = await db.requestStatusHistory.findFirstOrThrow({
        where: { newStatus: "REJECTED" },
      });
      expect(row.note).toBe(REASON);
      const note = await db.notification.findFirstOrThrow({ where: { userId: student.id } });
      expect(note.message).toContain("was rejected");
    });

    test("an in-progress request can be rejected too", async () => {
      const { staff, request } = await setup();
      await change(staff, request.requestNumber, "PENDING", "IN_PROGRESS");
      expect(
        (await change(staff, request.requestNumber, "IN_PROGRESS", "REJECTED", REASON)).ok,
      ).toBe(true);
    });

    test("colleagues, other departments, students and unassigned staff can't change it", async () => {
      const { student, colleague, outsider, request } = await setup();
      expect(await change(colleague, request.requestNumber, "PENDING", "IN_PROGRESS")).toEqual({
        ok: false,
        reason: "notAllowed",
      });
      expect(await change(outsider, request.requestNumber, "PENDING", "IN_PROGRESS")).toEqual({
        ok: false,
        reason: "notFound",
      });
      expect(await change(student, request.requestNumber, "PENDING", "REJECTED", REASON)).toEqual({
        ok: false,
        reason: "notAllowed",
      });
      expect(await db.requestStatusHistory.count({ where: { kind: "STATUS_CHANGED" } })).toBe(0);
      expect(await db.notification.count()).toBe(0);
    });

    test("nobody starts work on an unassigned request, and staff can't take one themselves", async () => {
      const { staff, admin, request } = await setup({ assigned: false });
      expect(await change(staff, request.requestNumber, "PENDING", "IN_PROGRESS")).toEqual({
        ok: false,
        reason: "notAllowed",
      });
      expect(await change(admin, request.requestNumber, "PENDING", "IN_PROGRESS")).toEqual({
        ok: false,
        reason: "notAllowed",
      });
      expect(
        (await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).assignedStaffId,
      ).toBeNull();
    });

    test("an admin's change also tells the assigned staff member (design §6.6)", async () => {
      const { student, staff, admin, request } = await setup();
      expect((await change(admin, request.requestNumber, "PENDING", "REJECTED", REASON)).ok).toBe(
        true,
      );
      const recipients = (await db.notification.findMany()).map((n) => n.userId).sort();
      expect(recipients).toEqual([student.id, staff.id].sort());
    });

    test("a deactivated staff member's open session can't change anything", async () => {
      const { staff, colleague, admin, request } = await setup();
      // Unassign first, as deactivation must (design §6.3), then hand it to a colleague.
      await assignRequest(db, request.id, { by: admin.id, to: colleague.id });
      await db.user.update({ where: { id: staff.id }, data: { isActive: false } });
      expect(await change(staff, request.requestNumber, "PENDING", "IN_PROGRESS")).toEqual({
        ok: false,
        reason: "notAllowed",
      });
    });

    test("a change made on an out-of-date page is a conflict, never applied twice", async () => {
      const { staff, request } = await setup();
      await change(staff, request.requestNumber, "PENDING", "IN_PROGRESS");
      // The page still showed Pending; the staff member now tries to reject it.
      expect(await change(staff, request.requestNumber, "PENDING", "REJECTED", REASON)).toEqual({
        ok: false,
        reason: "conflict",
      });
    });

    test("a reassignment since the page loaded stops the old assignee", async () => {
      const { staff, colleague, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: colleague.id });
      expect(await change(staff, request.requestNumber, "PENDING", "IN_PROGRESS")).toEqual({
        ok: false,
        reason: "notAllowed",
      });
      expect((await change(colleague, request.requestNumber, "PENDING", "IN_PROGRESS")).ok).toBe(
        true,
      );
    });

    test("a double click makes one change, and the second press reports it done", async () => {
      const { staff, request } = await setup();
      const [a, b] = await Promise.all([
        change(staff, request.requestNumber, "PENDING", "IN_PROGRESS"),
        change(staff, request.requestNumber, "PENDING", "IN_PROGRESS"),
      ]);
      expect([a, b].every((r) => r.ok)).toBe(true);
      expect([a, b].filter((r) => r.ok && r.duplicate)).toHaveLength(1);
      expect(await db.requestStatusHistory.count({ where: { kind: "STATUS_CHANGED" } })).toBe(1);
      expect(await db.notification.count()).toBe(1);
    });

    test("completing and rejecting at the same moment: exactly one wins, the other is a conflict", async () => {
      const { staff, request } = await setup();
      await change(staff, request.requestNumber, "PENDING", "IN_PROGRESS");
      const results = await Promise.all([
        change(staff, request.requestNumber, "IN_PROGRESS", "COMPLETED"),
        change(staff, request.requestNumber, "IN_PROGRESS", "REJECTED", REASON),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok && r.reason === "conflict")).toHaveLength(1);
      const stored = await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } });
      const finals = await db.requestStatusHistory.findMany({
        where: { requestId: request.id, oldStatus: "IN_PROGRESS" },
      });
      expect(finals).toHaveLength(1);
      expect(finals[0]!.newStatus).toBe(stored.status);
    });

    test("a reassignment racing a status change leaves a consistent request", async () => {
      const { staff, colleague, admin, request } = await setup();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const changing = changeRequestStatus(
        db,
        {
          actor: actorOf(staff),
          requestNumber: request.requestNumber,
          expected: "PENDING",
          to: "IN_PROGRESS",
          clientKey: CLIENT,
        },
        () => gate,
      );
      // The reassignment waits for the row lock the status change holds.
      const reassigning = assignRequest(db, request.id, { by: admin.id, to: colleague.id });
      await new Promise((resolve) => setTimeout(resolve, 150));
      release();
      expect((await changing).ok).toBe(true);
      await reassigning;
      const stored = await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } });
      expect(stored.status).toBe("IN_PROGRESS");
      expect(stored.assignedStaffId).toBe(colleague.id);
      const changedBy = await db.requestStatusHistory.findFirstOrThrow({
        where: { kind: "STATUS_CHANGED" },
      });
      expect(changedBy.changedById).toBe(staff.id);
    });

    test("a failure part-way through leaves nothing behind", async () => {
      const { staff, request } = await setup();
      await expect(
        changeRequestStatus(
          db,
          {
            actor: actorOf(staff),
            requestNumber: request.requestNumber,
            expected: "PENDING",
            to: "IN_PROGRESS",
            clientKey: CLIENT,
          },
          async () => {
            throw new Error("disk full");
          },
        ),
      ).rejects.toThrow("disk full");
      expect(
        (await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).status,
      ).toBe("PENDING");
      expect(await db.requestStatusHistory.count({ where: { kind: "STATUS_CHANGED" } })).toBe(0);
      expect(await db.notification.count()).toBe(0);
      expect(await db.auditEvent.count({ where: { action: "REQUEST_STATUS_CHANGED" } })).toBe(0);
    });

    test("a malformed number is not found without touching the database", async () => {
      const { staff } = await setup();
      expect(await change(staff, "REQ-1; DROP", "PENDING", "IN_PROGRESS")).toEqual({
        ok: false,
        reason: "notFound",
      });
    });
  });

  describe("rejection reasons", () => {
    test("are cleaned, and must be 5 to 500 characters", () => {
      expect(validateRejectionReason("  Fine reason \r\n with lines  ")).toEqual({
        ok: true,
        value: "Fine reason\n with lines",
      });
      expect(validateRejectionReason("")).toMatchObject({ ok: false });
      expect(validateRejectionReason("abcd")).toMatchObject({ ok: false });
      expect(validateRejectionReason("abcde")).toMatchObject({ ok: true });
      expect(validateRejectionReason("é".repeat(500))).toMatchObject({ ok: true });
      expect(validateRejectionReason("é".repeat(501))).toMatchObject({ ok: false });
    });
  });

  describe("comments", () => {
    test("the assignee's comment reaches the student, and only the student", async () => {
      const { student, staff, request } = await setup();
      const result = await addComment(db, {
        actor: actorOf(staff),
        requestNumber: request.requestNumber,
        content: "Which room are you in?",
      });
      expect(result).toMatchObject({ ok: true, duplicate: false });
      const notes = await db.notification.findMany();
      expect(notes.map((n) => n.userId)).toEqual([student.id]);
      expect(notes[0]!.message).toContain("replied on your request");
    });

    test("colleagues may read but not comment; other departments don't even see it", async () => {
      const { colleague, outsider, request } = await setup();
      const content = "Not mine to answer.";
      expect(
        await addComment(db, {
          actor: actorOf(colleague),
          requestNumber: request.requestNumber,
          content,
        }),
      ).toEqual({ ok: false, reason: "notAllowed" });
      expect(
        await addComment(db, {
          actor: actorOf(outsider),
          requestNumber: request.requestNumber,
          content,
        }),
      ).toEqual({ ok: false, reason: "notFound" });
      expect(await db.comment.count()).toBe(0);
    });

    test("an admin's comment reaches the student and the assigned staff member", async () => {
      const { student, staff, admin, request } = await setup();
      await addComment(db, {
        actor: actorOf(admin),
        requestNumber: request.requestNumber,
        content: "Please prioritise this one.",
      });
      expect((await db.notification.findMany()).map((n) => n.userId).sort()).toEqual(
        [student.id, staff.id].sort(),
      );
    });

    test("a student comment still reaches only the assignee", async () => {
      const { student, staff, request } = await setup();
      await addComment(db, {
        actor: actorOf(student),
        requestNumber: request.requestNumber,
        content: "Room 214.",
      });
      expect((await db.notification.findMany()).map((n) => n.userId)).toEqual([staff.id]);
    });

    test("nobody comments on a finished request", async () => {
      const { staff, request } = await setup();
      await change(staff, request.requestNumber, "PENDING", "REJECTED", REASON);
      expect(
        await addComment(db, {
          actor: actorOf(staff),
          requestNumber: request.requestNumber,
          content: "One more thing.",
        }),
      ).toEqual({ ok: false, reason: "final" });
    });
  });

  describe("the database refuses what the app would refuse", () => {
    test("a status change recorded for anyone but the assignee or an admin", async () => {
      const { colleague, outsider, student, request } = await setup();
      for (const by of [colleague, outsider, student]) {
        await expect(
          db.$transaction([
            db.serviceRequest.update({
              where: { id: request.id },
              data: { status: "IN_PROGRESS" },
            }),
            db.requestStatusHistory.create({
              data: {
                requestId: request.id,
                kind: "STATUS_CHANGED",
                oldStatus: "PENDING",
                newStatus: "IN_PROGRESS",
                changedById: by.id,
              },
            }),
          ]),
        ).rejects.toThrow(/only the assigned staff member or an admin/);
      }
    });

    test("an assignment recorded by anyone but an active admin", async () => {
      const { staff, colleague, request } = await setup();
      await expect(
        db.requestStatusHistory.create({
          data: {
            requestId: request.id,
            kind: "ASSIGNED",
            assignedToId: colleague.id,
            changedById: staff.id,
          },
        }),
      ).rejects.toThrow(/only an active admin assigns/);
    });

    test("a creation recorded for someone other than the request's student", async () => {
      const { staff, request } = await setup();
      await expect(
        db.requestStatusHistory.create({
          data: {
            requestId: request.id,
            kind: "CREATED",
            newStatus: "PENDING",
            changedById: staff.id,
          },
        }),
      ).rejects.toThrow(/its own active student/);
    });

    test("a comment by a colleague, another department, another student or an inactive admin", async () => {
      const { colleague, outsider, admin, request } = await setup();
      const stranger = await makeStudent(db);
      for (const author of [colleague, outsider, stranger]) {
        await expect(
          db.comment.create({
            data: { requestId: request.id, authorId: author.id, content: "Hi" },
          }),
        ).rejects.toThrow(/only the request's student, its assigned staff member or an admin/);
      }
      // The system keeps an active admin (B8), so another one stays.
      await makeAdmin(db);
      await db.user.update({ where: { id: admin.id }, data: { isActive: false } });
      await expect(
        db.comment.create({ data: { requestId: request.id, authorId: admin.id, content: "Hi" } }),
      ).rejects.toThrow(/only the request's student/);
    });
  });

  describe("the database refuses inactive students too", () => {
    test("a creation recorded for a deactivated student", async () => {
      const { student, request } = await setup();
      await db.user.update({ where: { id: student.id }, data: { isActive: false } });
      await expect(
        db.requestStatusHistory.create({
          data: {
            requestId: request.id,
            kind: "CREATED",
            newStatus: "PENDING",
            changedById: student.id,
          },
        }),
      ).rejects.toThrow(/its own active student/);
    });

    test("a comment by a student whose university record is closed", async () => {
      const { student, request } = await setup();
      await db.studentRecord.update({
        where: { studentCode: student.studentCode! },
        data: { isActive: false },
      });
      await expect(
        db.comment.create({ data: { requestId: request.id, authorId: student.id, content: "Hi" } }),
      ).rejects.toThrow(/only the request's student/);
    });
  });

  describe("staff notifications", () => {
    test("list, count and mark only the staff member's own, about their department", async () => {
      const { student, staff, colleague, request } = await setup();
      await addComment(db, {
        actor: actorOf(student),
        requestNumber: request.requestNumber,
        content: "Hello",
      });
      // A misfiled one about another department's request is never shown.
      const elsewhere = await makeDepartment(db, "Library");
      const other = await makeRequest(db, student.id, elsewhere.service.id, {});
      await db.notification.create({
        data: { userId: staff.id, requestId: other.id, message: "Misfiled." },
      });

      const list = await listNotifications(db, actorOf(staff), 1);
      expect(list.rows.map((n) => n.requestNumber)).toEqual([request.requestNumber]);
      expect(await countUnread(db, actorOf(staff))).toBe(1);
      expect(list.unread).toBe(1);
      expect((await listNotifications(db, actorOf(colleague), 1)).total).toBe(0);
      expect(await markAllRead(db, actorOf(colleague), list.newestId!)).toBe(0);
      expect(await markAllRead(db, actorOf(staff), list.newestId!)).toBe(1);
      expect(await countUnread(db, actorOf(staff))).toBe(0);
    });

    test("mark all as read never covers a notification still being written when the page was read", async () => {
      const { student, request } = await setup();
      const studentActor = actorOf(student);
      // A slow transaction takes an id first and commits last.
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let slowId = 0;
      const slow = db.$transaction(async (tx) => {
        await notify(tx, { userId: student.id, requestId: request.id, message: "Slow update." });
        slowId = (await tx.notification.findFirstOrThrow({ orderBy: { id: "desc" } })).id;
        await gate;
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      // A quicker one takes a later id and commits first.
      await db.$transaction((tx) =>
        notify(tx, { userId: student.id, requestId: request.id, message: "Quick update." }),
      );

      // The page read waits for the slow one, so everything up to its newest id is on it.
      let listed = false;
      const reading = listNotifications(db, studentActor, 1).then((page) => {
        listed = true;
        return page;
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(listed).toBe(false);
      release();
      await slow;
      const page = await reading;
      expect(page.rows.map((n) => n.id)).toContain(slowId);
      expect(await markAllRead(db, studentActor, page.newestId!)).toBe(2);
    });
  });
});
