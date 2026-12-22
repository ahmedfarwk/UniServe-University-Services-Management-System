import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";

import { createSession } from "@/lib/auth/sessions";

import {
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
} from "../support/fixtures";
import { hasTestDatabase, resetTables } from "../support/test-db";

/**
 * The B7 Server Action itself (design §7: "each page batch includes a test that calls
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

const { assignAction } = await import("@/app/actions/request-assign");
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

const assign = (fields: Record<string, string>) =>
  outcome(() => assignAction({ attempt: 0 }, form(fields)));

describe.skipIf(!hasTestDatabase)("the B7 assign action's server-side checks", () => {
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
    return { student, staff, colleague, outsider, admin, request };
  }

  const signInAs = async (userId: string) => {
    cookie.token = (await createSession(db, userId)).token;
  };
  const unchanged = async (id: number) => {
    const r = await db.serviceRequest.findUniqueOrThrow({ where: { id } });
    expect(r.assignedStaffId).toBeNull();
    expect(await db.requestStatusHistory.count({ where: { kind: "ASSIGNED" } })).toBe(0);
    expect(await db.notification.count()).toBe(0);
    expect(await db.auditEvent.count({ where: { action: "REQUEST_ASSIGNED" } })).toBe(0);
  };

  test("an admin's assignment is saved, and the page reloads with a confirmation", async () => {
    const { admin, staff, request } = await setup();
    await signInAs(admin.id);
    const result = await assign({
      requestNumber: request.requestNumber,
      staffId: staff.id,
      expected: "",
    });
    expect(result.navigation).toEqual({
      kind: "redirect",
      to: `/requests/${request.requestNumber}?assigned=${staff.id}`,
    });
    expect(
      (await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).assignedStaffId,
    ).toBe(staff.id);
  });

  test("signed out, or with a forged cookie: sent to sign in, back to the request", async () => {
    const { staff, request } = await setup();
    for (const token of [undefined, "f".repeat(64)]) {
      cookie.token = token;
      const result = await assign({ requestNumber: request.requestNumber, staffId: staff.id });
      expect(result.navigation).toEqual({
        kind: "redirect",
        to: `/login?next=${encodeURIComponent(`/requests/${request.requestNumber}`)}`,
      });
    }
    await unchanged(request.id);
  });

  test("students and staff, even the request's own department, get 'not found'", async () => {
    const { student, staff, colleague, outsider, request } = await setup();
    for (const user of [student, staff, colleague, outsider]) {
      await signInAs(user.id);
      const result = await assign({ requestNumber: request.requestNumber, staffId: staff.id });
      expect(result.navigation?.kind, user.id).toBe("notFound");
    }
    await unchanged(request.id);
  });

  test("a staff member of another department, or nobody, is refused with a reason", async () => {
    const { admin, outsider, request } = await setup();
    await signInAs(admin.id);
    expect(
      (await assign({ requestNumber: request.requestNumber, staffId: outsider.id })).state?.error,
    ).toBe("Choose an active staff member of IT Services.");
    expect((await assign({ requestNumber: request.requestNumber, staffId: "" })).state?.error).toBe(
      "Choose who should handle it.",
    );
    expect(
      (await assign({ requestNumber: request.requestNumber, staffId: "x".repeat(65) })).state
        ?.error,
    ).toBe("Choose who should handle it.");
    await unchanged(request.id);
  });

  test("a page that saw someone else assigned gets a reload message", async () => {
    const { admin, staff, colleague, request } = await setup();
    await signInAs(admin.id);
    await assign({ requestNumber: request.requestNumber, staffId: staff.id, expected: "" });
    const stale = await assign({
      requestNumber: request.requestNumber,
      staffId: colleague.id,
      expected: "",
    });
    expect(stale.state?.formError).toMatchObject({
      title: "This request was assigned by someone else",
      reload: true,
    });
  });

  test("malformed numbers and fields are not found, and change nothing", async () => {
    const { admin, staff, request } = await setup();
    await signInAs(admin.id);
    for (const bad of ["", "REQ-1", "../admin", "REQ-2026-000001' OR '1'='1"]) {
      expect((await assign({ requestNumber: bad, staffId: staff.id })).navigation?.kind).toBe(
        "notFound",
      );
    }
    expect(
      (
        await assign({
          requestNumber: request.requestNumber,
          staffId: staff.id,
          expected: "y".repeat(65),
        })
      ).navigation?.kind,
    ).toBe("notFound");
    await unchanged(request.id);
  });

  test("hidden fields can't pick the actor", async () => {
    const { admin, staff, request } = await setup();
    await signInAs(staff.id);
    const result = await assign({
      requestNumber: request.requestNumber,
      staffId: staff.id,
      actorId: admin.id,
      changedById: admin.id,
      role: "ADMIN",
    });
    expect(result.navigation?.kind).toBe("notFound");
    await unchanged(request.id);
  });

  test("a deactivated admin's session can't assign", async () => {
    const { admin, staff, request } = await setup();
    await signInAs(admin.id);
    // The system keeps an active admin (B8), so another one stays.
    await makeAdmin(db);
    await db.user.update({ where: { id: admin.id }, data: { isActive: false } });
    const result = await assign({ requestNumber: request.requestNumber, staffId: staff.id });
    expect(result.navigation?.kind).toBe("redirect");
    await unchanged(request.id);
  });
});
