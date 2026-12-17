import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";

import { createSession } from "@/lib/auth/sessions";

import { makeAdmin, makeDepartment, makeStaff, makeStudent } from "../support/fixtures";
import { hasTestDatabase, resetTables } from "../support/test-db";

/**
 * The Send Request Server Action itself (design §7): who may call it is decided on the server
 * from the session cookie alone, whatever the form says. Next's cookie and navigation helpers
 * are replaced with stand-ins; the action, its auth checks and the database are the real ones,
 * on the dedicated test database.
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
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Navigation("redirect", to);
  },
  notFound: () => {
    throw new Navigation("notFound");
  },
}));

const { createRequestAction } = await import("@/app/actions/requests");
const { db } = await import("@/lib/prisma");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function send(fields: Record<string, string>) {
  try {
    return { state: await createRequestAction({ attempt: 0 }, form(fields)) };
  } catch (error) {
    if (error instanceof Navigation) return { navigation: { kind: error.kind, to: error.to } };
    throw error;
  }
}

describe.skipIf(!hasTestDatabase)("the Send Request action's server-side checks", () => {
  let serviceId: string;
  let fields: Record<string, string>;

  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await resetTables(db);
    cookie.token = undefined;
    const it = await makeDepartment(db, "IT Services");
    serviceId = String(it.service.id);
    fields = {
      serviceId,
      title: "Printer in lab 3 is jammed",
      description: "The printer shows a paper jam error after every page.",
      location: "",
    };
  });

  async function signInAs(userId: string) {
    cookie.token = (await createSession(db, userId)).token;
  }

  test("a signed-in student's request is sent and the action moves on to My Requests", async () => {
    const student = await makeStudent(db);
    await signInAs(student.id);
    const result = await send(fields);
    expect(result.navigation).toEqual({
      kind: "redirect",
      to: expect.stringMatching(/^\/requests\?sent=REQ-\d{4}-\d{6}$/),
    });
    expect(await db.serviceRequest.count({ where: { studentId: student.id } })).toBe(1);
  });

  test("signed out: sent to sign-in, and nothing is created", async () => {
    expect((await send(fields)).navigation).toEqual({
      kind: "redirect",
      to: `/login?next=${encodeURIComponent(`/services/${serviceId}/new`)}`,
    });
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("a made-up session cookie counts as signed out", async () => {
    cookie.token = "A".repeat(43);
    expect((await send(fields)).navigation?.kind).toBe("redirect");
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("staff get 'not found', and nothing is created", async () => {
    const dept = await db.department.findFirstOrThrow();
    const staff = await makeStaff(db, dept.id);
    await signInAs(staff.id);
    expect((await send(fields)).navigation).toEqual({ kind: "notFound", to: undefined });
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("admins get 'not found', and nothing is created", async () => {
    const admin = await makeAdmin(db);
    await signInAs(admin.id);
    expect((await send(fields)).navigation).toEqual({ kind: "notFound", to: undefined });
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("staff can't send a request in a student's name through hidden form fields", async () => {
    const student = await makeStudent(db);
    const dept = await db.department.findFirstOrThrow();
    const staff = await makeStaff(db, dept.id);
    await signInAs(staff.id);
    const result = await send({ ...fields, studentId: student.id, role: "STUDENT" });
    expect(result.navigation?.kind).toBe("notFound");
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("a deactivated student's existing session no longer sends requests", async () => {
    const student = await makeStudent(db);
    await signInAs(student.id);
    await db.user.update({ where: { id: student.id }, data: { isActive: false } });
    expect((await send(fields)).navigation?.kind).toBe("redirect");
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("a student whose student record was closed can no longer send requests", async () => {
    const student = await makeStudent(db);
    await signInAs(student.id);
    await db.studentRecord.update({
      where: { studentCode: student.studentCode! },
      data: { isActive: false },
    });
    expect((await send(fields)).navigation?.kind).toBe("redirect");
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("a student with a temporary password is sent to change it first", async () => {
    const student = await makeStudent(db);
    await db.user.update({ where: { id: student.id }, data: { mustChangePassword: true } });
    await signInAs(student.id);
    expect((await send(fields)).navigation).toEqual({ kind: "redirect", to: "/change-password" });
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("an expired session no longer sends requests", async () => {
    const student = await makeStudent(db);
    await signInAs(student.id);
    const lastWeek = Date.now() - 8 * 24 * 60 * 60 * 1000;
    await db.session.updateMany({
      data: { createdAt: new Date(lastWeek), expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await send(fields)).navigation?.kind).toBe("redirect");
    expect(await db.serviceRequest.count()).toBe(0);
  });

  test("a malformed or unknown service id is refused without creating anything", async () => {
    const student = await makeStudent(db);
    await signInAs(student.id);
    for (const bad of ["0", "-1", "1e3", "abc", "99999"]) {
      const result = await send({ ...fields, serviceId: bad });
      expect(result.state?.error?.title).toBe("This service isn’t taking requests right now");
    }
    expect(await db.serviceRequest.count()).toBe(0);
  });
});
