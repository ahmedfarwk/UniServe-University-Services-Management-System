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
 * The B6 Server Actions themselves (design §7: "each page batch includes a test that calls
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

const { changeStatusAction } = await import("@/app/actions/request-status");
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

const changeStatus = (fields: Record<string, string>) =>
  outcome(() => changeStatusAction({ attempt: 0 }, form(fields)));

describe.skipIf(!hasTestDatabase)("the B6 status action's server-side checks", () => {
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await resetTables(db);
    cookie.token = undefined;
  });

  async function setup() {
    const it = await makeDepartment(db, "IT Services");
    const library = await makeDepartment(db, "Library");
    const student = await makeStudent(db);
    const staff = await makeStaff(db, it.department.id);
    const colleague = await makeStaff(db, it.department.id);
    const outsider = await makeStaff(db, library.department.id);
    const admin = await makeAdmin(db);
    const request = await makeRequest(db, student.id, it.service.id);
    await assignRequest(db, request.id, { by: admin.id, to: staff.id });
    return { student, staff, colleague, outsider, admin, request };
  }

  const signInAs = async (userId: string) => {
    cookie.token = (await createSession(db, userId)).token;
  };
  const start = (requestNumber: string, extra: Record<string, string> = {}) => ({
    requestNumber,
    expected: "PENDING",
    to: "IN_PROGRESS",
    ...extra,
  });
  const unchanged = async (id: number) => {
    const r = await db.serviceRequest.findUniqueOrThrow({ where: { id } });
    expect(r.status).toBe("PENDING");
    expect(await db.requestStatusHistory.count({ where: { kind: "STATUS_CHANGED" } })).toBe(0);
    expect(await db.notification.count()).toBe(0);
  };

  test("the assignee's change is saved, and the page reloads with a confirmation", async () => {
    const { staff, student, request } = await setup();
    await signInAs(staff.id);
    const result = await changeStatus(start(request.requestNumber));
    expect(result.navigation).toEqual({
      kind: "redirect",
      to: `/requests/${request.requestNumber}?updated=IN_PROGRESS`,
    });
    expect((await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe(
      "IN_PROGRESS",
    );
    expect((await db.notification.findMany()).map((n) => n.userId)).toEqual([student.id]);
  });

  test("signed out: sent to sign in, back to the request", async () => {
    const { request } = await setup();
    const result = await changeStatus(start(request.requestNumber));
    expect(result.navigation).toEqual({
      kind: "redirect",
      to: `/login?next=${encodeURIComponent(`/requests/${request.requestNumber}`)}`,
    });
    await unchanged(request.id);
  });

  test("a forged cookie is treated as signed out", async () => {
    const { request } = await setup();
    cookie.token = "f".repeat(64);
    expect((await changeStatus(start(request.requestNumber))).navigation?.kind).toBe("redirect");
    await unchanged(request.id);
  });

  test("students and staff of another department get 'not found'", async () => {
    const { student, outsider, request } = await setup();
    for (const user of [student, outsider]) {
      await signInAs(user.id);
      expect((await changeStatus(start(request.requestNumber))).navigation?.kind).toBe("notFound");
    }
    await unchanged(request.id);
  });

  test("an admin may change it (B7, design §7)", async () => {
    const { admin, request } = await setup();
    await signInAs(admin.id);
    expect((await changeStatus(start(request.requestNumber))).navigation).toEqual({
      kind: "redirect",
      to: `/requests/${request.requestNumber}?updated=IN_PROGRESS`,
    });
    expect((await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe(
      "IN_PROGRESS",
    );
  });

  test("a colleague who isn't assigned is told why", async () => {
    const { colleague, request } = await setup();
    await signInAs(colleague.id);
    const result = await changeStatus(start(request.requestNumber));
    expect(result.state?.formError?.title).toBe("You can’t change this request");
    await unchanged(request.id);
  });

  test("hidden fields can't pick the actor, assignee or student", async () => {
    const { colleague, staff, student, request } = await setup();
    await signInAs(colleague.id);
    const result = await changeStatus(
      start(request.requestNumber, {
        changedById: staff.id,
        actorId: staff.id,
        assignedStaffId: colleague.id,
        studentId: student.id,
        userId: staff.id,
      }),
    );
    expect(result.state?.formError).toBeDefined();
    await unchanged(request.id);
  });

  test("an unknown target or status, or a malformed number, changes nothing", async () => {
    const { staff, request } = await setup();
    await signInAs(staff.id);
    for (const fields of [
      start(request.requestNumber, { to: "RESOLVED" }),
      start(request.requestNumber, { expected: "DONE" }),
      start(request.requestNumber, { to: "" }),
    ]) {
      expect((await changeStatus(fields)).navigation?.kind).toBe("notFound");
    }
    expect((await changeStatus(start("REQ-2026-ABCDEF"))).navigation?.kind).toBe("notFound");
    expect((await changeStatus(start("REQ-2026-999999"))).navigation?.kind).toBe("notFound");
    await unchanged(request.id);
  });

  test("an invalid move is refused, and a rejection without a reason is explained", async () => {
    const { staff, request } = await setup();
    await signInAs(staff.id);
    const skip = await changeStatus(start(request.requestNumber, { to: "COMPLETED" }));
    expect(skip.state?.formError?.title).toBe("You can’t change this request");
    const reject = await changeStatus(
      start(request.requestNumber, { to: "REJECTED", reason: " " }),
    );
    expect(reject.state).toEqual({ attempt: 1, error: "Write the reason the student will read." });
    const huge = await changeStatus(
      start(request.requestNumber, { to: "REJECTED", reason: "x".repeat(30_000) }),
    );
    expect(huge.state?.error).toBe("Keep the reason to 500 characters or fewer.");
    await unchanged(request.id);
  });

  test("a page that is out of date gets the reload message", async () => {
    const { staff, request } = await setup();
    await signInAs(staff.id);
    await changeStatus(start(request.requestNumber));
    const stale = await changeStatus(
      start(request.requestNumber, { to: "REJECTED", reason: "Not ours to do." }),
    );
    expect(stale.state?.formError?.title).toBe("This request was updated by someone else");
  });

  test("a temporary password sends the user to change it first", async () => {
    const { staff, request } = await setup();
    await db.user.update({ where: { id: staff.id }, data: { mustChangePassword: true } });
    await signInAs(staff.id);
    expect((await changeStatus(start(request.requestNumber))).navigation).toEqual({
      kind: "redirect",
      to: "/change-password",
    });
    await unchanged(request.id);
  });

  test("a deactivated account's session no longer works", async () => {
    const { staff, colleague, admin, request } = await setup();
    await signInAs(staff.id);
    await assignRequest(db, request.id, { by: admin.id, to: colleague.id });
    await db.user.update({ where: { id: staff.id }, data: { isActive: false } });
    expect((await changeStatus(start(request.requestNumber))).navigation?.kind).toBe("redirect");
    await unchanged(request.id);
  });
});
