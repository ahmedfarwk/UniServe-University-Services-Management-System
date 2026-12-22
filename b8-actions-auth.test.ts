import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";

import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/sessions";

import { makeAdmin, makeDepartment, makeStaff, makeStudent } from "../support/fixtures";
import { hasTestDatabase, resetTables } from "../support/test-db";

/**
 * The B8 Server Actions themselves (design §7: "each page batch includes a test that calls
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

const actions = await import("@/app/actions/accounts");
const { db } = await import("@/lib/prisma");

process.env.PASSWORD_HASH_COST = "1024"; // honoured only under the test runner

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

type Action = (previous: { attempt: number }, data: FormData) => Promise<unknown>;
const call = (action: Action, fields: Record<string, string>) =>
  outcome(() => action({ attempt: 0 }, form(fields)));

const TEMP = "Harbour-Lantern-58";

describe.skipIf(!hasTestDatabase)("the B8 account actions' server-side checks", () => {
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
    const staff = await makeStaff(db, it.department.id);
    const admin = await makeAdmin(db);
    const other = await makeAdmin(db);
    return { it, student, staff, admin, other };
  }

  const signInAs = async (userId: string) => {
    cookie.token = (await createSession(db, userId)).token;
  };

  /** Every action, aimed at `target`, with fields that would succeed for an admin. */
  const everyAction = (w: Awaited<ReturnType<typeof setup>>) =>
    [
      [
        actions.createAccountAction,
        {
          role: "ADMIN",
          username: "new.admin",
          fullName: "New Admin",
          password: TEMP,
        },
      ],
      [actions.resetPasswordAction, { userId: w.other.id, password: TEMP }],
      [actions.setActiveAction, { userId: w.other.id, active: "false" }],
      [
        actions.changeRoleAction,
        {
          userId: w.other.id,
          role: "STAFF",
          departmentId: String(w.it.department.id),
          employeeId: "EMP-NEW",
        },
      ],
      [actions.clearLockoutAction, { userId: w.other.id }],
    ] as [Action, Record<string, string>][];

  const nothingChanged = async (w: Awaited<ReturnType<typeof setup>>) => {
    expect(await db.user.count({ where: { username: "new.admin" } })).toBe(0);
    const other = await db.user.findUniqueOrThrow({ where: { id: w.other.id } });
    expect(other).toMatchObject({ role: "ADMIN", isActive: true, mustChangePassword: false });
    expect(
      await db.auditEvent.count({
        where: {
          action: {
            in: [
              "ACCOUNT_CREATED",
              "PASSWORD_RESET",
              "USER_DEACTIVATED",
              "ROLE_CHANGED",
              "LOCKOUT_CLEARED",
            ],
          },
        },
      }),
    ).toBe(0);
  };

  test("signed out: every action sends to sign-in and changes nothing", async () => {
    const w = await setup();
    for (const [action, fields] of everyAction(w)) {
      expect((await call(action, fields)).navigation).toEqual({
        kind: "redirect",
        to: "/login?next=%2Fadmin%2Fusers",
      });
    }
    await nothingChanged(w);
  });

  test("students and staff get not found from every action", async () => {
    const w = await setup();
    for (const who of [w.student, w.staff]) {
      await signInAs(who.id);
      for (const [action, fields] of everyAction(w)) {
        expect((await call(action, fields)).navigation).toEqual({ kind: "notFound" });
      }
    }
    await nothingChanged(w);
  });

  test("an admin still on a temporary password is sent to change it first", async () => {
    const w = await setup();
    await db.user.update({ where: { id: w.admin.id }, data: { mustChangePassword: true } });
    await signInAs(w.admin.id);
    for (const [action, fields] of everyAction(w)) {
      expect((await call(action, fields)).navigation).toEqual({
        kind: "redirect",
        to: "/change-password",
      });
    }
    await nothingChanged(w);
  });

  test("a deactivated admin's session can do nothing", async () => {
    const w = await setup();
    await signInAs(w.admin.id);
    await db.user.update({ where: { id: w.admin.id }, data: { isActive: false } });
    for (const [action, fields] of everyAction(w)) {
      expect((await call(action, fields)).navigation?.kind).toBe("redirect");
    }
    await nothingChanged(w);
  });

  test("an admin's create, reset, role change and deactivation each land on the account", async () => {
    const w = await setup();
    await signInAs(w.admin.id);
    const created = await call(actions.createAccountAction, {
      role: "STAFF",
      username: "Mona.Adel",
      fullName: "Mona Adel",
      employeeId: "emp-501",
      departmentId: String(w.it.department.id),
      password: TEMP,
    });
    const mona = await db.user.findUniqueOrThrow({ where: { username: "mona.adel" } });
    expect(created.navigation).toEqual({
      kind: "redirect",
      to: `/admin/users/${mona.id}?done=created`,
    });

    const reset = await call(actions.resetPasswordAction, { userId: w.staff.id, password: TEMP });
    expect(reset.navigation?.to).toBe(`/admin/users/${w.staff.id}?done=reset`);
    const staff = await db.user.findUniqueOrThrow({ where: { id: w.staff.id } });
    expect(await verifyPassword(TEMP, staff.passwordHash)).toBe(true);

    const role = await call(actions.changeRoleAction, { userId: w.staff.id, role: "ADMIN" });
    expect(role.navigation?.to).toBe(`/admin/users/${w.staff.id}?done=role`);

    const off = await call(actions.setActiveAction, { userId: w.student.id, active: "false" });
    expect(off.navigation?.to).toBe(`/admin/users/${w.student.id}?done=deactivated`);
    const unlocked = await call(actions.clearLockoutAction, { userId: w.student.id });
    expect(unlocked.navigation?.to).toBe(`/admin/users/${w.student.id}?done=unlocked`);
  });

  test("forged fields: a student role, an odd account id, an odd flag, one's own account", async () => {
    const w = await setup();
    await signInAs(w.admin.id);
    const student = await call(actions.createAccountAction, {
      role: "STUDENT",
      username: "new.admin",
      fullName: "New Admin",
      password: TEMP,
    });
    expect(student.state).toMatchObject({ fieldErrors: { role: expect.any(String) } });
    expect(
      (await call(actions.changeRoleAction, { userId: w.student.id, role: "ADMIN" })).navigation,
    ).toEqual({ kind: "notFound" });
    expect(
      (await call(actions.setActiveAction, { userId: "x".repeat(65), active: "false" })).navigation,
    ).toEqual({ kind: "notFound" });
    expect(
      (await call(actions.setActiveAction, { userId: w.other.id, active: "maybe" })).navigation,
    ).toEqual({ kind: "notFound" });
    expect(
      (await call(actions.resetPasswordAction, { userId: "", password: TEMP })).navigation,
    ).toEqual({ kind: "notFound" });
    const self = await call(actions.setActiveAction, { userId: w.admin.id, active: "false" });
    expect(self.state).toMatchObject({
      formError: { title: expect.stringMatching(/own account/) },
    });
    await nothingChanged(w);
  });
});
