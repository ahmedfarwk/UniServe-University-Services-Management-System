import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  countUnread,
  listNotifications,
  markAllRead,
  markRead,
  markRequestRead,
  NOTIFICATIONS_PAGE_SIZE,
} from "@/features/notifications/notifications";

import { actorOf, makeDepartment, makeRequest, makeStaff, makeStudent } from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

describe.skipIf(!hasTestDatabase)("a student's notifications against PostgreSQL", () => {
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
    const other = await makeStudent(db);
    const staff = await makeStaff(db, it.department.id);
    const mine = await makeRequest(db, student.id, it.service.id);
    const theirs = await makeRequest(db, other.id, it.service.id);
    return { it, student, other, staff, mine, theirs };
  }

  const notify = (userId: string, requestId: number, message: string, minutesAgo = 0) =>
    db.notification.create({
      data: {
        userId,
        requestId,
        message,
        createdAt: new Date(Date.now() - minutesAgo * 60_000),
      },
    });

  test("lists only the student's own notifications about their own requests, newest first", async () => {
    const { student, other, staff, mine, theirs } = await setup();
    await notify(student.id, mine.id, "Older", 10);
    await notify(student.id, mine.id, "Newer", 1);
    await notify(other.id, theirs.id, "Someone else's");
    await notify(staff.id, mine.id, "The staff member's");
    // Misfiled: addressed to the student but about another student's request.
    await notify(student.id, theirs.id, "Misfiled");

    const list = await listNotifications(db, actorOf(student), 1);
    expect(list.rows.map((n) => n.message)).toEqual(["Newer", "Older"]);
    expect(list.rows[0]).toMatchObject({
      requestNumber: mine.requestNumber,
      requestTitle: mine.title,
      isRead: false,
    });
    expect(list).toMatchObject({ total: 2, unread: 2, page: 1, pageCount: 1 });
    expect(await countUnread(db, actorOf(student))).toBe(2);
  });

  test("pages hold twenty, and a page past the end shows the last one", async () => {
    const { student, mine } = await setup();
    for (let i = 0; i < NOTIFICATIONS_PAGE_SIZE + 3; i += 1) {
      await notify(student.id, mine.id, `Update ${i}`, 100 - i);
    }
    expect(NOTIFICATIONS_PAGE_SIZE).toBe(20);
    const first = await listNotifications(db, actorOf(student), 1);
    expect(first.rows).toHaveLength(20);
    expect(first.rows[0]!.message).toBe(`Update ${NOTIFICATIONS_PAGE_SIZE + 2}`);
    const last = await listNotifications(db, actorOf(student), 99);
    expect(last).toMatchObject({ page: 2, pageCount: 2 });
    expect(last.rows.map((n) => n.message)).toEqual(["Update 2", "Update 1", "Update 0"]);
  });

  test("no notifications: an empty first page", async () => {
    const { student } = await setup();
    expect(await listNotifications(db, actorOf(student), 1)).toMatchObject({
      rows: [],
      total: 0,
      unread: 0,
      page: 1,
      pageCount: 1,
    });
  });

  test("marking one as read changes only that one and lowers the unread count", async () => {
    const { student, mine } = await setup();
    const a = await notify(student.id, mine.id, "A");
    const b = await notify(student.id, mine.id, "B");
    expect(await markRead(db, actorOf(student), a.id)).toBe(true);
    expect((await db.notification.findUniqueOrThrow({ where: { id: a.id } })).isRead).toBe(true);
    expect((await db.notification.findUniqueOrThrow({ where: { id: b.id } })).isRead).toBe(false);
    expect(await countUnread(db, actorOf(student))).toBe(1);
    // Marking it again is harmless.
    expect(await markRead(db, actorOf(student), a.id)).toBe(true);
  });

  test("another student's notification can't be marked, and stays unread", async () => {
    const { student, other, theirs, mine } = await setup();
    const theirsNote = await notify(other.id, theirs.id, "Theirs");
    const misfiled = await notify(student.id, theirs.id, "Misfiled");
    expect(await markRead(db, actorOf(student), theirsNote.id)).toBe(false);
    expect(await markRead(db, actorOf(student), misfiled.id)).toBe(false);
    expect(await markRead(db, actorOf(student), 999_999)).toBe(false);
    expect(await db.notification.count({ where: { isRead: true } })).toBe(0);
    await notify(student.id, mine.id, "Mine");
    expect(await countUnread(db, actorOf(other))).toBe(1);
  });

  test("mark all as read covers only what the page showed: one arriving meanwhile stays unread", async () => {
    const { student, other, mine, theirs } = await setup();
    await notify(student.id, mine.id, "Seen 1");
    const seen = await notify(student.id, mine.id, "Seen 2");
    const otherStudents = await notify(other.id, theirs.id, "Not mine");
    const arrived = await notify(student.id, mine.id, "Arrived after the page loaded");

    expect(await markAllRead(db, actorOf(student), seen.id)).toBe(2);
    expect(await countUnread(db, actorOf(student))).toBe(1);
    expect((await db.notification.findUniqueOrThrow({ where: { id: arrived.id } })).isRead).toBe(
      false,
    );
    expect(
      (await db.notification.findUniqueOrThrow({ where: { id: otherStudents.id } })).isRead,
    ).toBe(false);
  });

  test("opening a request marks its notifications read, and no others", async () => {
    const { it, student, mine } = await setup();
    const second = await makeRequest(db, student.id, it.service.id);
    await notify(student.id, mine.id, "About the first");
    await notify(student.id, mine.id, "Also about the first");
    await notify(student.id, second.id, "About the second");
    expect(await markRequestRead(db, actorOf(student), mine.requestNumber)).toBe(2);
    // Another student's request number marks nothing.
    expect(
      await markRequestRead(
        db,
        actorOf(student),
        (await makeRequest(db, (await makeStudent(db)).id, it.service.id)).requestNumber,
      ),
    ).toBe(0);
    expect(await countUnread(db, actorOf(student))).toBe(1);
  });

  test("marking at the same moment from two tabs leaves a consistent count", async () => {
    const { student, mine } = await setup();
    const notes = await Promise.all(
      Array.from({ length: 6 }, (_, i) => notify(student.id, mine.id, `N${i}`)),
    );
    const newest = Math.max(...notes.map((n) => n.id));
    await Promise.all([
      markAllRead(db, actorOf(student), newest),
      markAllRead(db, actorOf(student), newest),
      ...notes.map((n) => markRead(db, actorOf(student), n.id)),
      markRequestRead(db, actorOf(student), mine.requestNumber),
    ]);
    expect(await countUnread(db, actorOf(student))).toBe(0);
    expect(await db.notification.count()).toBe(6);
  });
});
