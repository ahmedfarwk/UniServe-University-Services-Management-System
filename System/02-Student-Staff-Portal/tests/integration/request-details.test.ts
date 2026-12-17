import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { addComment, COMMENT_REPEAT_WINDOW_MS } from "@/features/comments/add-comment";
import { canOpenRequest, getRequestFor } from "@/features/requests/request-details";

import {
  assignRequest,
  changeStatus,
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
  actorOf,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 60));

describe.skipIf(!hasTestDatabase)("a student's request details against PostgreSQL", () => {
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

  /** A request in IT Services with its first timeline row, as B4 creates it. */
  async function setup() {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const staff = await makeStaff(db, it.department.id);
    const admin = await makeAdmin(db);
    const request = await makeRequest(db, student.id, it.locationService.id, {
      location: "Library, room 2",
    });
    return { it, student, staff, admin, request };
  }

  describe("reading", () => {
    test("the owner's request is their own", async () => {
      const { student, request } = await setup();
      expect(await canOpenRequest(db, actorOf(student), request.requestNumber)).toBe(true);
    });

    test("shows everything about the student's own request, read from the database", async () => {
      const { student, staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });
      await changeStatus(db, request.id, { by: staff.id, from: "PENDING", to: "IN_PROGRESS" });

      const details = await getRequestFor(db, actorOf(student), request.requestNumber);
      expect(details).toMatchObject({
        requestNumber: request.requestNumber,
        title: request.title,
        description: request.description,
        location: "Library, room 2",
        status: "IN_PROGRESS",
        rejectionReason: null,
        serviceName: "IT Services Repair",
        departmentName: "IT Services",
        assignee: { fullName: staff.fullName },
        canComment: true,
        path: ["PENDING", "IN_PROGRESS"],
      });
      expect(details!.createdAt).toEqual(request.createdAt);
      expect(details!.updatedAt).toBeInstanceOf(Date);
      expect(details!.events.map((e) => e.kind)).toEqual(["created", "assigned", "status"]);
      expect(details!.events[0]).toMatchObject({ kind: "created", actor: "You" });
      expect(details!.events[1]).toMatchObject({
        kind: "assigned",
        actor: admin.fullName,
        assignee: staff.fullName,
      });
      expect(details!.events[2]).toMatchObject({
        kind: "status",
        actor: staff.fullName,
        to: "IN_PROGRESS",
      });
    });

    test("never shows staff usernames, employee ids or anything but a name", async () => {
      const { student, staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });
      const details = await getRequestFor(db, actorOf(student), request.requestNumber);
      const text = JSON.stringify(details);
      expect(text).not.toContain(staff.username!);
      expect(text).not.toContain(admin.username!);
      expect(text).not.toContain(staff.id);
      expect(text).not.toContain(admin.id);
      expect(text).not.toContain("passwordHash");
    });

    test("another student's request and an unknown number look exactly the same: not found", async () => {
      const { request } = await setup();
      const other = await makeStudent(db);
      expect(await getRequestFor(db, actorOf(other), request.requestNumber)).toBeNull();
      expect(await getRequestFor(db, actorOf(other), "REQ-2026-999999")).toBeNull();
      expect(await canOpenRequest(db, actorOf(other), request.requestNumber)).toBe(false);
      expect(await canOpenRequest(db, actorOf(other), "REQ-2026-999999")).toBe(false);
      expect(await canOpenRequest(db, actorOf(other), "not-a-number")).toBe(false);
    });

    test("a malformed request number is not found without touching the database rows", async () => {
      const { student } = await setup();
      for (const bad of ["", "REQ-2026-1", "req-2026-000001", "REQ-2026-000001 ", "1 OR 1=1"]) {
        expect(await getRequestFor(db, actorOf(student), bad)).toBeNull();
      }
    });

    test("a rejected request shows its reason and takes no comments", async () => {
      const { student, admin, request } = await setup();
      await changeStatus(db, request.id, {
        by: admin.id,
        from: "PENDING",
        to: "REJECTED",
        reason: "Printers are handled by the library desk.",
      });
      const details = await getRequestFor(db, actorOf(student), request.requestNumber);
      expect(details).toMatchObject({
        status: "REJECTED",
        rejectionReason: "Printers are handled by the library desk.",
        canComment: false,
        path: ["PENDING", "REJECTED"],
      });
    });

    test("comments appear in the timeline in time order, with who wrote them", async () => {
      const { student, staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });
      await db.comment.create({
        data: { requestId: request.id, authorId: staff.id, content: "Which printer exactly?" },
      });
      await pause();
      await addComment(db, {
        actor: actorOf(student),
        requestNumber: request.requestNumber,
        content: "The one by the window.",
      });
      const details = await getRequestFor(db, actorOf(student), request.requestNumber);
      const comments = details!.events.filter((e) => e.kind === "comment");
      expect(comments).toEqual([
        expect.objectContaining({
          actor: staff.fullName,
          role: "IT Services",
          text: "Which printer exactly?",
        }),
        expect.objectContaining({ actor: "You", text: "The one by the window." }),
      ]);
    });

    test("an unassignment names who was removed", async () => {
      const { student, staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });
      await assignRequest(db, request.id, { by: admin.id, to: null });
      const details = await getRequestFor(db, actorOf(student), request.requestNumber);
      expect(details!.events.at(-1)).toMatchObject({
        kind: "unassigned",
        actor: admin.fullName,
        assignee: staff.fullName,
      });
      expect(details!.assignee).toBeNull();
    });
  });

  describe("commenting (US-18)", () => {
    test("a student comments on their own request; the assigned staff member is notified", async () => {
      const { student, staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });

      const result = await addComment(db, {
        actor: actorOf(student),
        requestNumber: request.requestNumber,
        content: "  It happens on the second floor too.\r\n",
      });
      expect(result).toMatchObject({ ok: true, duplicate: false });

      const comments = await db.comment.findMany({ where: { requestId: request.id } });
      expect(comments).toEqual([
        expect.objectContaining({
          authorId: student.id,
          content: "It happens on the second floor too.",
        }),
      ]);
      const notified = await db.notification.findMany();
      expect(notified).toEqual([
        expect.objectContaining({ userId: staff.id, requestId: request.id, isRead: false }),
      ]);
      expect(notified[0]!.message).toContain(request.requestNumber);
    });

    test("an unassigned request: the comment is saved and nobody is notified", async () => {
      const { student, request } = await setup();
      const result = await addComment(db, {
        actor: actorOf(student),
        requestNumber: request.requestNumber,
        content: "Any news?",
      });
      expect(result.ok).toBe(true);
      expect(await db.comment.count()).toBe(1);
      expect(await db.notification.count()).toBe(0);
    });

    test("the student is never notified of their own comment", async () => {
      const { student, staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });
      await addComment(db, {
        actor: actorOf(student),
        requestNumber: request.requestNumber,
        content: "Thanks!",
      });
      expect(await db.notification.count({ where: { userId: student.id } })).toBe(0);
    });

    test("an empty or overlong comment changes nothing", async () => {
      const { student, request } = await setup();
      for (const content of ["", "   ", "x".repeat(1001)]) {
        const result = await addComment(db, {
          actor: actorOf(student),
          requestNumber: request.requestNumber,
          content,
        });
        expect(result).toMatchObject({ ok: false, reason: "invalid" });
      }
      expect(await db.comment.count()).toBe(0);
    });

    test("another student's request: not found, nothing saved, nobody notified", async () => {
      const { staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });
      const other = await makeStudent(db);
      const result = await addComment(db, {
        actor: actorOf(other),
        requestNumber: request.requestNumber,
        content: "Hello",
      });
      expect(result).toEqual({ ok: false, reason: "notFound" });
      expect(await db.comment.count()).toBe(0);
      expect(await db.notification.count()).toBe(0);
    });

    test("completed and rejected requests take no new comments (design §6.1)", async () => {
      const { student, staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });
      await changeStatus(db, request.id, { by: staff.id, from: "PENDING", to: "IN_PROGRESS" });
      await changeStatus(db, request.id, { by: staff.id, from: "IN_PROGRESS", to: "COMPLETED" });
      expect(
        await addComment(db, {
          actor: actorOf(student),
          requestNumber: request.requestNumber,
          content: "One more thing",
        }),
      ).toEqual({ ok: false, reason: "final" });

      const second = await makeRequest(db, student.id, (await db.service.findFirstOrThrow()).id);
      await changeStatus(db, second.id, {
        by: admin.id,
        from: "PENDING",
        to: "REJECTED",
        reason: "Not something we handle.",
      });
      expect(
        await addComment(db, {
          actor: actorOf(student),
          requestNumber: second.requestNumber,
          content: "Why?",
        }),
      ).toEqual({ ok: false, reason: "final" });
      expect(await db.comment.count()).toBe(0);
    });

    test("the database itself refuses a comment on a final request", async () => {
      const { student, admin, request } = await setup();
      await changeStatus(db, request.id, {
        by: admin.id,
        from: "PENDING",
        to: "REJECTED",
        reason: "Not something we handle.",
      });
      await expect(
        db.comment.create({ data: { requestId: request.id, authorId: student.id, content: "Hi" } }),
      ).rejects.toThrow();
    });

    test("a deactivated student, or one whose record was closed, can't comment", async () => {
      const { student, request } = await setup();
      await db.studentRecord.update({
        where: { studentCode: student.studentCode! },
        data: { isActive: false },
      });
      expect(
        await addComment(db, {
          actor: actorOf(student),
          requestNumber: request.requestNumber,
          content: "Hello",
        }),
      ).toEqual({ ok: false, reason: "notAllowed" });
      await db.studentRecord.update({
        where: { studentCode: student.studentCode! },
        data: { isActive: true },
      });
      await db.user.update({ where: { id: student.id }, data: { isActive: false } });
      expect(
        await addComment(db, {
          actor: actorOf(student),
          requestNumber: request.requestNumber,
          content: "Hello",
        }),
      ).toEqual({ ok: false, reason: "notAllowed" });
      expect(await db.comment.count()).toBe(0);
    });

    test("the same comment sent twice at once is saved once, and notifies once", async () => {
      const { student, staff, admin, request } = await setup();
      await assignRequest(db, request.id, { by: admin.id, to: staff.id });
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          addComment(
            db,
            { actor: actorOf(student), requestNumber: request.requestNumber, content: "Any news?" },
            pause,
          ),
        ),
      );
      expect(results.every((r) => r.ok)).toBe(true);
      expect(results.filter((r) => r.ok && !r.duplicate)).toHaveLength(1);
      expect(await db.comment.count()).toBe(1);
      expect(await db.notification.count()).toBe(1);
    });

    test("different comments, or the same words later on, are all kept", async () => {
      const { student, request } = await setup();
      const send = (content: string) =>
        addComment(db, {
          actor: actorOf(student),
          requestNumber: request.requestNumber,
          content,
        });
      await send("Any news?");
      await send("Still waiting.");
      await db.$executeRaw`ALTER TABLE "Comment" DISABLE TRIGGER "Comment_append_only"`;
      try {
        await db.comment.updateMany({
          data: { createdAt: new Date(Date.now() - COMMENT_REPEAT_WINDOW_MS - 1000) },
        });
      } finally {
        await db.$executeRaw`ALTER TABLE "Comment" ENABLE TRIGGER "Comment_append_only"`;
      }
      const later = await send("Any news?");
      expect(later).toMatchObject({ ok: true, duplicate: false });
      expect(await db.comment.count()).toBe(3);
    });

    test("a comment racing the request's completion: either it lands first, or it is refused", async () => {
      for (let round = 0; round < 3; round += 1) {
        await resetTables(db);
        const { student, staff, admin, request } = await setup();
        await assignRequest(db, request.id, { by: admin.id, to: staff.id });
        await changeStatus(db, request.id, { by: staff.id, from: "PENDING", to: "IN_PROGRESS" });

        const [comment] = await Promise.all([
          addComment(
            db,
            { actor: actorOf(student), requestNumber: request.requestNumber, content: "Wait!" },
            pause,
          ),
          changeStatus(db, request.id, { by: staff.id, from: "IN_PROGRESS", to: "COMPLETED" }),
        ]);
        expect(
          (await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).status,
        ).toBe("COMPLETED");
        const saved = await db.comment.findMany({ where: { requestId: request.id } });
        if (comment.ok) {
          expect(saved).toHaveLength(1);
        } else {
          expect(comment).toEqual({ ok: false, reason: "final" });
          expect(saved).toHaveLength(0);
        }
      }
    });
  });
});
