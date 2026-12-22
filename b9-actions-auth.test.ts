import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";

import { createSession } from "@/lib/auth/sessions";

import { makeAdmin, makeDepartment, makeStaff, makeStudent } from "../support/fixtures";
import { hasTestDatabase, resetTables } from "../support/test-db";

/**
 * The B9 Server Actions themselves (design §7: "each page batch includes a test that calls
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

const actions = await import("@/app/actions/services");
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

type Action = (previous: { attempt: number }, data: FormData) => Promise<unknown>;
const call = (action: Action, fields: Record<string, string>) =>
  outcome(() => action({ attempt: 0 }, form(fields)));

describe.skipIf(!hasTestDatabase)("the B9 service actions' server-side checks", () => {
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
    const admin = await makeAdmin(db);
    return { it, library, student, staff, admin };
  }

  const signInAs = async (userId: string) => {
    cookie.token = (await createSession(db, userId)).token;
  };

  const version = async (id: number) =>
    (await db.service.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString();

  /** Every action, with fields that would succeed for an admin. */
  const everyAction = async (w: Awaited<ReturnType<typeof setup>>) =>
    [
      [
        actions.createServiceAction,
        {
          name: "Laptop loan",
          description: "Borrow a laptop for up to two weeks.",
          categoryId: String(w.it.category.id),
        },
      ],
      [
        actions.updateServiceAction,
        {
          serviceId: String(w.it.service.id),
          version: await version(w.it.service.id),
          name: "Renamed service",
          description: "A test service.",
          categoryId: String(w.library.category.id),
        },
      ],
      [actions.setServiceActiveAction, { serviceId: String(w.it.service.id), active: "false" }],
    ] as [Action, Record<string, string>][];

  const nothingChanged = async (w: Awaited<ReturnType<typeof setup>>) => {
    expect(
      await db.service.count({ where: { name: { in: ["Laptop loan", "Renamed service"] } } }),
    ).toBe(0);
    expect(await db.service.findUniqueOrThrow({ where: { id: w.it.service.id } })).toMatchObject({
      name: w.it.service.name,
      categoryId: w.it.category.id,
      isActive: true,
    });
    expect(await db.auditEvent.count({ where: { action: { startsWith: "SERVICE_" } } })).toBe(0);
  };

  test("signed out: every action sends to sign-in and changes nothing", async () => {
    const w = await setup();
    for (const [action, fields] of await everyAction(w)) {
      expect((await call(action, fields)).navigation).toEqual({
        kind: "redirect",
        to: "/login?next=%2Fadmin%2Fservices",
      });
    }
    await nothingChanged(w);
  });

  test("students and staff get not found from every action", async () => {
    const w = await setup();
    for (const who of [w.student, w.staff]) {
      await signInAs(who.id);
      for (const [action, fields] of await everyAction(w)) {
        expect((await call(action, fields)).navigation).toEqual({ kind: "notFound" });
      }
    }
    await nothingChanged(w);
  });

  test("an admin still on a temporary password is sent to change it first", async () => {
    const w = await setup();
    await db.user.update({ where: { id: w.admin.id }, data: { mustChangePassword: true } });
    await signInAs(w.admin.id);
    for (const [action, fields] of await everyAction(w)) {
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
    await makeAdmin(db); // so the database allows this admin's deactivation
    await db.user.update({ where: { id: w.admin.id }, data: { isActive: false } });
    for (const [action, fields] of await everyAction(w)) {
      expect((await call(action, fields)).navigation?.kind).toBe("redirect");
    }
    await nothingChanged(w);
  });

  test("an admin's create, edit and deactivation each land on the service's page", async () => {
    const w = await setup();
    await signInAs(w.admin.id);
    const created = await call(actions.createServiceAction, {
      name: " Laptop   loan ",
      description: "Borrow a laptop for up to two weeks.",
      categoryId: String(w.it.category.id),
      requiresLocation: "on",
    });
    const laptop = await db.service.findFirstOrThrow({ where: { name: "Laptop loan" } });
    expect(laptop.requiresLocation).toBe(true);
    expect(created.navigation).toEqual({
      kind: "redirect",
      to: `/admin/services/${laptop.id}?done=created`,
    });

    const edited = await call(actions.updateServiceAction, {
      serviceId: String(laptop.id),
      version: laptop.updatedAt.toISOString(),
      name: "Laptop loan",
      description: "Borrow a laptop for up to three weeks.",
      categoryId: String(w.it.category.id),
    });
    expect(edited.navigation).toEqual({
      kind: "redirect",
      to: `/admin/services/${laptop.id}?done=saved`,
    });
    expect(
      (await db.service.findUniqueOrThrow({ where: { id: laptop.id } })).requiresLocation,
    ).toBe(false);

    const off = await call(actions.setServiceActiveAction, {
      serviceId: String(laptop.id),
      active: "false",
    });
    expect(off.navigation).toEqual({
      kind: "redirect",
      to: `/admin/services/${laptop.id}?done=deactivated`,
    });
    expect(
      (
        await db.auditEvent.findMany({
          where: { targetId: String(laptop.id) },
          orderBy: { id: "asc" },
        })
      ).map((e) => e.action),
    ).toEqual(["SERVICE_CREATED", "SERVICE_UPDATED", "SERVICE_DEACTIVATED"]);
  });

  test("refusals come back as messages, with what was typed", async () => {
    const w = await setup();
    await signInAs(w.admin.id);
    const bad = await call(actions.createServiceAction, {
      name: "x",
      description: "Borrow a laptop for up to two weeks.",
      categoryId: String(w.it.category.id),
    });
    expect(bad.state).toMatchObject({
      attempt: 1,
      values: { name: "x", categoryId: String(w.it.category.id) },
      fieldErrors: { name: "Use 3 to 120 characters." },
    });

    const stale = await call(actions.updateServiceAction, {
      serviceId: String(w.it.service.id),
      version: new Date(0).toISOString(),
      name: "Renamed service",
      description: "A test service.",
      categoryId: String(w.it.category.id),
    });
    expect(stale.state).toMatchObject({ formError: { reload: true } });

    const again = await call(actions.setServiceActiveAction, {
      serviceId: String(w.it.service.id),
      active: "true",
    });
    expect(again.state).toMatchObject({
      formError: { title: "This service is already active", reload: true },
    });
    await nothingChanged(w);
  });

  test("odd ids and values are not found, never an error", async () => {
    const w = await setup();
    await signInAs(w.admin.id);
    for (const serviceId of ["", "0", "-1", "abc", "1.5", "99999999999", "999999"]) {
      expect(
        (await call(actions.setServiceActiveAction, { serviceId, active: "false" })).navigation,
      ).toEqual({ kind: "notFound" });
    }
    expect(
      (
        await call(actions.setServiceActiveAction, {
          serviceId: String(w.it.service.id),
          active: "maybe",
        })
      ).navigation,
    ).toEqual({ kind: "notFound" });
    await nothingChanged(w);
  });
});
