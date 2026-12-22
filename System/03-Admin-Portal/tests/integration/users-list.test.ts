import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { getAccount, listAccounts, USERS_PAGE_SIZE } from "@/features/users/accounts";
import { parseUsersParams } from "@/features/users/users-params";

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

/** The Users page and an account's page (design §8.1, US-15), read from PostgreSQL. */
describe.skipIf(!hasTestDatabase)("accounts, as an admin sees them", () => {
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

  async function world() {
    const it = await makeDepartment(db, "IT Services");
    const library = await makeDepartment(db, "Library");
    const admin = await makeAdmin(db);
    const staff = await makeStaff(db, it.department.id);
    const librarian = await makeStaff(db, library.department.id);
    const student = await makeStudent(db);
    await db.user.update({
      where: { id: staff.id },
      data: { fullName: "Mona Adel", mustChangePassword: true },
    });
    await db.user.update({
      where: { id: librarian.id },
      data: { fullName: "Karim 100% Saleh", isActive: false },
    });
    return { it, library, admin, staff, librarian, student };
  }

  const list = (
    actor: Parameters<typeof actorOf>[0],
    params: Parameters<typeof parseUsersParams>[0] = {},
    now?: Date,
  ) => listAccounts(db, actorOf(actor), parseUsersParams(params), now);
  const names = (page: { rows: { fullName: string }[] }) => page.rows.map((r) => r.fullName);

  test("every account, by name, with its role, department and status; no secrets", async () => {
    const w = await world();
    const page = await list(w.admin);
    expect(page.total).toBe(4);
    expect(names(page)).toEqual(
      [w.admin.fullName, "Karim 100% Saleh", "Mona Adel", w.student.fullName].toSorted((a, b) =>
        a.localeCompare(b),
      ),
    );
    const mona = page.rows.find((r) => r.fullName === "Mona Adel")!;
    expect(mona).toMatchObject({
      id: w.staff.id,
      role: "STAFF",
      username: w.staff.username,
      employeeId: w.staff.employeeId,
      departmentName: "IT Services",
      isActive: true,
      mustChangePassword: true,
      lockedUntil: null,
    });
    const keys = page.rows.flatMap((r) => Object.keys(r));
    expect(keys).not.toContain("passwordHash");
    expect(JSON.stringify(page)).not.toMatch(/scrypt\$/);
    expect(page.counts).toEqual({ STUDENT: 1, STAFF: 2, ADMIN: 1 });
  });

  test("search: name, username, student code or employee ID, taken literally", async () => {
    const w = await world();
    expect(names(await list(w.admin, { q: "mona" }))).toEqual(["Mona Adel"]);
    expect(names(await list(w.admin, { q: w.staff.username!.toUpperCase() }))).toEqual([
      "Mona Adel",
    ]);
    expect(names(await list(w.admin, { q: w.student.studentCode! }))).toEqual([w.student.fullName]);
    expect(names(await list(w.admin, { q: w.librarian.employeeId!.toLowerCase() }))).toEqual([
      "Karim 100% Saleh",
    ]);
    expect(names(await list(w.admin, { q: "100%" }))).toEqual(["Karim 100% Saleh"]);
    expect(names(await list(w.admin, { q: "%" }))).toEqual(["Karim 100% Saleh"]);
  });

  test("filters: role, status, a temporary password, department", async () => {
    const w = await world();
    expect(names(await list(w.admin, { role: "STAFF" }))).toEqual([
      "Karim 100% Saleh",
      "Mona Adel",
    ]);
    expect(names(await list(w.admin, { status: "inactive" }))).toEqual(["Karim 100% Saleh"]);
    expect((await list(w.admin, { status: "active" })).total).toBe(3);
    expect(names(await list(w.admin, { status: "temporary" }))).toEqual(["Mona Adel"]);
    expect(names(await list(w.admin, { department: String(w.library.department.id) }))).toEqual([
      "Karim 100% Saleh",
    ]);
    // Role counts ignore the role filter, so every tab shows its number.
    expect((await list(w.admin, { role: "ADMIN" })).counts.STAFF).toBe(2);
  });

  test("sorting by newest and oldest; pages of twenty", async () => {
    const w = await world();
    const newest = await list(w.admin, { sort: "newest" });
    expect(newest.rows[0]!.fullName).toBe(w.student.fullName);
    expect((await list(w.admin, { sort: "oldest" })).rows[0]!.fullName).toBe(w.admin.fullName);
    for (let i = 0; i < 20; i += 1) await makeStudent(db);
    const second = await list(w.admin, { page: "2" });
    expect(second.rows).toHaveLength(24 - USERS_PAGE_SIZE);
    expect(second.pageCount).toBe(2);
    // A page past the end shows the last one.
    expect((await list(w.admin, { page: "9" })).page).toBe(2);
  });

  test("a sign-in lockout shows, with when it ends", async () => {
    const w = await world();
    const now = new Date();
    for (let i = 0; i < 5; i += 1) {
      await db.loginAttempt.create({
        data: {
          kind: "SIGN_IN",
          identifier: `staff:${w.staff.username!}`,
          clientKey: "local",
          createdAt: new Date(now.getTime() - (5 - i) * 1000),
        },
      });
    }
    const mona = (await list(w.admin, { q: "mona" }, now)).rows[0]!;
    expect(mona.lockedUntil).toBeInstanceOf(Date);
    expect(mona.lockedUntil!.getTime()).toBeGreaterThan(now.getTime());
    const later = new Date(now.getTime() + 20 * 60_000);
    expect((await list(w.admin, { q: "mona" }, later)).rows[0]!.lockedUntil).toBeNull();
  });

  test("nobody but an admin sees accounts", async () => {
    const w = await world();
    for (const someone of [w.staff, w.student]) {
      expect((await list(someone)).rows).toEqual([]);
      expect(await getAccount(db, actorOf(someone), w.admin.id)).toBeNull();
    }
  });

  describe("an account's page", () => {
    test("details, open requests, what may be done, and its account history", async () => {
      const w = await world();
      const r = await makeRequest(db, w.student.id, w.it.service.id);
      await assignRequest(db, r.id, { by: w.admin.id, to: w.staff.id });
      await db.auditEvent.createMany({
        data: [
          {
            action: "SIGN_IN_SUCCEEDED",
            clientKey: "local",
            actorId: w.staff.id,
            targetId: w.staff.id,
          },
          {
            action: "PASSWORD_RESET",
            clientKey: "local",
            actorId: w.admin.id,
            targetId: w.staff.id,
          },
          { action: "SIGN_IN_FAILED", clientKey: "local", targetId: w.staff.id, detail: "x" },
        ],
      });
      const account = await getAccount(db, actorOf(w.admin), w.staff.id);
      expect(account).toMatchObject({
        id: w.staff.id,
        fullName: "Mona Adel",
        role: "STAFF",
        departmentName: "IT Services",
        openRequests: 1,
        mustChangePassword: true,
        actions: {
          resetPassword: true,
          deactivate: true,
          activate: false,
          changeRole: true,
          clearLockout: true,
        },
      });
      expect(account!.lastSignIn).toBeInstanceOf(Date);
      expect(account!.history.map((h) => h.action)).toEqual(["PASSWORD_RESET"]);
      expect(account!.history[0]!.actorName).toBe(w.admin.fullName);
      expect(JSON.stringify(account)).not.toMatch(/scrypt\$/);
    });

    test("an admin's own page offers nothing; an inactive admin sees nothing", async () => {
      const w = await world();
      const own = await getAccount(db, actorOf(w.admin), w.admin.id);
      expect(own!.isSelf).toBe(true);
      expect(Object.values(own!.actions).some(Boolean)).toBe(false);
      const other = await makeAdmin(db);
      await db.user.update({ where: { id: other.id }, data: { isActive: false } });
      expect(await getAccount(db, actorOf(other), w.admin.id)).toBeNull();
      const theirs = await getAccount(db, actorOf(w.admin), other.id);
      expect(theirs!.actions).toMatchObject({ activate: true, deactivate: false });
    });

    test("an unknown account is null", async () => {
      const w = await world();
      expect(await getAccount(db, actorOf(w.admin), "nobody")).toBeNull();
    });
  });
});
