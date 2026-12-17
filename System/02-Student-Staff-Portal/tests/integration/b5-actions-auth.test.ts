import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";

import { createSession } from "@/lib/auth/sessions";

import {
  assignRequest,
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
} from "../support/fixtures";
import { hasTestDatabase, resetTables } from "../support/test-db";

/**
 * The B5 Server Actions themselves (design §7: "each page batch includes a test that calls
 * every new action as every wrong role and expects a denial"). Next's cookie, cache and
 * navigation helpers are stand-ins; the actions, auth checks and database are real, on the
 * dedicated test database.
 */
const cookie = vi.hoisted(() => ({ token: undefined as string | undefined }));

class Navigation extends Error {
  constructor(
    readonly kind: "redirect" | "notFound",
    readonly to?: string,
  ) {
    super(kind);
  }
}

vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("../support/test-db");
  return { db: createTestClient() };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie.token ? { name: "session", value: cookie.token } : undefined),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Navigation("redirect", to);
  },
  notFound: () => {
    throw new Navigation("notFound");
  },
}));

const { addCommentAction } = await import("@/app/actions/comments");
const { markAllNotificationsReadAction, markNotificationReadAction } =
  await import("@/app/actions/notifications");
const { db } = await import("@/lib/prisma");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function outcome<T>(run: () => Promise<T>) {
  try {
    return { state: await run() };
  } catch (error) {
    if (error instanceof Navigation) return { navigation: { kind: error.kind, to: error.to } };
    throw error;
  }
}

const comment = (fields: Record<string, string>) =>
  outcome(() => addCommentAction({ attempt: 0 }, form(fields)));
const markOne = (fields: Record<string, string>) =>
  outcome(() => markNotificationReadAction({ done: 0 }, form(fields)));
const markAll = (fields: Record<string, string>) =>
  outcome(() => markAllNotificationsReadAction({ done: 0 }, form(fields)));

describe.skipIf(!hasTestDatabase)("the B5 actions' server-side checks", () => {
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await resetTables(db);
    cookie.token = undefined;
  });

  async function setup() {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    const other = await makeStudent(db);
    const staff = await makeStaff(db, it.department.id);
    const admin = await makeAdmin(db);
    const request = await makeRequest(db, student.id, it.service.id);
    await assignRequest(db, request.id, { by: admin.id, to: staff.id });
    const notification = await db.notification.create({
      data: { userId: student.id, requestId: request.id, message: "Assigned to IT Services." },
    });
    return { student, other, staff, admin, request, notification };
  }

  const signInAs = async (userId: string) => {
    cookie.token = (await createSession(db, userId)).token;
  };

  describe("adding a comment", () => {
    test("the owner's comment is saved, and the page reloads at it", async () => {
      const { student, request } = await setup();
      await signInAs(student.id);
      const result = await comment({ requestNumber: request.requestNumber, comment: "Any news?" });
      const saved = await db.comment.findFirstOrThrow();
      expect(result.navigation).toEqual({
        kind: "redirect",
        to: `/requests/${request.requestNumber}?commented=1#event-c${saved.id}`,
      });
      expect(saved).toMatchObject({ authorId: student.id, content: "Any news?" });
    });

    test("signed out: sent to sign-in and back to the request, nothing saved", async () => {
      const { request } = await setup();
      expect(
        (await comment({ requestNumber: request.requestNumber, comment: "Hi" })).navigation,
      ).toEqual({
        kind: "redirect",
        to: `/login?next=${encodeURIComponent(`/requests/${request.requestNumber}`)}`,
      });
      expect(await db.comment.count()).toBe(0);
    });

    test("staff of another department get 'not found'; an admin may comment (B7)", async () => {
      const { admin, request } = await setup();
      const library = await makeDepartment(db, "Library");
      const outsider = await makeStaff(db, library.department.id);
      await signInAs(outsider.id);
      const result = await comment({ requestNumber: request.requestNumber, comment: "Hi" });
      expect(result.navigation?.kind).toBe("notFound");
      expect(await db.comment.count()).toBe(0);

      await signInAs(admin.id);
      const posted = await comment({
        requestNumber: request.requestNumber,
        comment: "Looking into it.",
      });
      expect(posted.navigation?.kind).toBe("redirect");
      expect(await db.comment.findMany({ select: { authorId: true } })).toEqual([
        { authorId: admin.id },
      ]);
    });

    test("a colleague who isn't assigned is told why, and nothing is saved", async () => {
      const { request } = await setup();
      const it = await db.department.findFirstOrThrow({ where: { name: "IT Services" } });
      const colleague = await makeStaff(db, it.id);
      await signInAs(colleague.id);
      const result = await comment({ requestNumber: request.requestNumber, comment: "Hi" });
      expect(result.state?.formError?.title).toBe("Your comment wasn’t posted");
      expect(await db.comment.count()).toBe(0);
    });

    test("another student gets 'not found' for the request, and a hidden author field is ignored", async () => {
      const { student, other, request } = await setup();
      await signInAs(other.id);
      const result = await comment({
        requestNumber: request.requestNumber,
        comment: "Hi",
        authorId: student.id,
        studentId: student.id,
      });
      expect(result.navigation?.kind).toBe("notFound");
      expect(await db.comment.count()).toBe(0);
    });

    test("a malformed request number is 'not found'", async () => {
      const { student } = await setup();
      await signInAs(student.id);
      for (const bad of ["", "REQ-1", "../admin", "REQ-2026-000001' OR '1'='1"]) {
        expect((await comment({ requestNumber: bad, comment: "Hi" })).navigation?.kind).toBe(
          "notFound",
        );
      }
      expect(await db.comment.count()).toBe(0);
    });

    test("an empty comment comes back with its message", async () => {
      const { student, request } = await setup();
      await signInAs(student.id);
      expect(
        (await comment({ requestNumber: request.requestNumber, comment: "  " })).state,
      ).toEqual({ attempt: 1, error: "Write a comment before posting it." });
    });

    test("a comment that fits after cleaning is saved whole, never cut short", async () => {
      const { student, request } = await setup();
      await signInAs(student.id);
      // 900 visible characters, padded past 2,000 raw characters with trailing spaces.
      const lines = Array.from(
        { length: 30 },
        (_, i) => `Line ${String(i).padStart(2, "0")} ${"x".repeat(21)}`,
      );
      const raw = lines.map((line) => `${line}${" ".repeat(60)}`).join("\n");
      expect(raw.length).toBeGreaterThan(2000);
      const result = await comment({ requestNumber: request.requestNumber, comment: raw });
      expect(result.navigation?.kind).toBe("redirect");
      expect((await db.comment.findFirstOrThrow()).content).toBe(lines.join("\n"));
    });

    test("a huge paste is refused with the length message, not cut and saved", async () => {
      const { student, request } = await setup();
      await signInAs(student.id);
      const result = await comment({
        requestNumber: request.requestNumber,
        comment: "y".repeat(50_000),
      });
      expect(result.state).toEqual({
        attempt: 1,
        error: "Keep the comment to 1,000 characters or fewer.",
      });
      expect(await db.comment.count()).toBe(0);
    });

    test("a temporary password sends the student to change it first", async () => {
      const { student, request } = await setup();
      await db.user.update({ where: { id: student.id }, data: { mustChangePassword: true } });
      await signInAs(student.id);
      expect(
        (await comment({ requestNumber: request.requestNumber, comment: "Hi" })).navigation,
      ).toEqual({ kind: "redirect", to: "/change-password" });
      expect(await db.comment.count()).toBe(0);
    });
  });

  describe("marking notifications as read", () => {
    test("the owner marks one as read", async () => {
      const { student, notification } = await setup();
      await signInAs(student.id);
      expect((await markOne({ notificationId: String(notification.id) })).state).toEqual({
        done: 1,
      });
      expect(
        (await db.notification.findUniqueOrThrow({ where: { id: notification.id } })).isRead,
      ).toBe(true);
    });

    test("signed out, staff, admins and other students can't mark a student's notification", async () => {
      const { other, staff, admin, notification } = await setup();
      const fields = { notificationId: String(notification.id), upToId: String(notification.id) };
      expect((await markOne(fields)).navigation?.kind).toBe("redirect");
      expect((await markAll(fields)).navigation?.kind).toBe("redirect");
      // Admins have no notifications at all (design §6.6).
      await signInAs(admin.id);
      expect((await markOne(fields)).navigation?.kind).toBe("notFound");
      expect((await markAll(fields)).navigation?.kind).toBe("notFound");
      // Staff have their own: someone else's is "not found", and "mark all" marks only theirs.
      await signInAs(staff.id);
      expect((await markOne(fields)).navigation?.kind).toBe("notFound");
      expect((await markAll(fields)).state).toEqual({ done: 1 });
      await signInAs(other.id);
      expect((await markOne(fields)).navigation?.kind).toBe("notFound");
      expect((await markAll(fields)).state).toEqual({ done: 1 });
      expect(
        (await db.notification.findUniqueOrThrow({ where: { id: notification.id } })).isRead,
      ).toBe(false);
    });

    test("mark all as read stops at the newest one shown", async () => {
      const { student, request, notification } = await setup();
      const later = await db.notification.create({
        data: { userId: student.id, requestId: request.id, message: "Arrived later." },
      });
      await signInAs(student.id);
      await markAll({ upToId: String(notification.id) });
      expect(
        (await db.notification.findUniqueOrThrow({ where: { id: notification.id } })).isRead,
      ).toBe(true);
      expect((await db.notification.findUniqueOrThrow({ where: { id: later.id } })).isRead).toBe(
        false,
      );
    });

    test("malformed ids change nothing", async () => {
      const { student } = await setup();
      await signInAs(student.id);
      for (const bad of ["", "0", "-1", "1.5", "abc", "99999999999"]) {
        expect((await markOne({ notificationId: bad })).navigation?.kind).toBe("notFound");
        expect((await markAll({ upToId: bad })).state).toEqual({ done: 1 });
      }
      expect(await db.notification.count({ where: { isRead: true } })).toBe(0);
    });
  });
});
