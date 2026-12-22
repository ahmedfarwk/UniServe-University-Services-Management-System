import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";

import { makeAdmin, makeDepartment, makeStaff, makeStudent } from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const SESSION = (n: number) => n.toString(16).padStart(64, "0");

/**
 * The database's own floor under account management (design §5, §6.7, B8): the system never
 * loses its last active admin, and an account that is deactivated or changes role keeps no
 * session, whatever the app does.
 */
describe.skipIf(!hasTestDatabase)("account guards in the database", () => {
  let db: PrismaClient;
  let other: PrismaClient;
  beforeAll(() => {
    db = createTestClient();
    other = createTestClient();
  });
  afterAll(async () => {
    await Promise.all([db.$disconnect(), other.$disconnect()]);
  });
  beforeEach(async () => {
    await resetTables(db);
  });

  const session = (userId: string, n: number) =>
    db.session.create({
      data: { id: SESSION(n), userId, expiresAt: new Date(Date.now() + 60_000) },
    });

  describe("the last active admin", () => {
    test("can't be deactivated", async () => {
      const admin = await makeAdmin(db);
      await expect(
        db.user.update({ where: { id: admin.id }, data: { isActive: false } }),
      ).rejects.toThrow(/last active admin/);
      expect((await db.user.findUniqueOrThrow({ where: { id: admin.id } })).isActive).toBe(true);
    });

    test("can't be made a staff member", async () => {
      const admin = await makeAdmin(db);
      const it = await makeDepartment(db);
      await expect(
        db.user.update({
          where: { id: admin.id },
          data: { role: "STAFF", departmentId: it.department.id, employeeId: "EMP-77" },
        }),
      ).rejects.toThrow(/last active admin/);
    });

    test("with another active admin one may go; then the other is the last", async () => {
      const first = await makeAdmin(db);
      const second = await makeAdmin(db);
      const it = await makeDepartment(db);
      await db.user.update({
        where: { id: first.id },
        data: { role: "STAFF", departmentId: it.department.id, employeeId: "EMP-77" },
      });
      await expect(
        db.user.update({ where: { id: second.id }, data: { isActive: false } }),
      ).rejects.toThrow(/last active admin/);
    });

    test("an inactive admin doesn't count", async () => {
      const admin = await makeAdmin(db);
      const gone = await db.user.create({
        data: {
          role: "ADMIN",
          fullName: "Gone Admin",
          username: "gone.admin",
          passwordHash: "scrypt$1024$8$1$c2FsdA==$aGFzaA==",
          isActive: false,
        },
      });
      await expect(
        db.user.update({ where: { id: admin.id }, data: { isActive: false } }),
      ).rejects.toThrow(/last active admin/);
      // Bringing the other one back first makes it possible.
      await db.user.update({ where: { id: gone.id }, data: { isActive: true } });
      await db.user.update({ where: { id: admin.id }, data: { isActive: false } });
    });

    test("two admins deactivating each other at the same moment can't leave none", async () => {
      const a = await makeAdmin(db);
      const b = await makeAdmin(db);
      // Both updates are written before either transaction commits.
      let release!: () => void;
      const bothWritten = new Promise<void>((resolve) => (release = resolve));
      let written = 0;
      const deactivate = (client: PrismaClient, id: string) =>
        client.$transaction(async (tx) => {
          await tx.user.update({ where: { id }, data: { isActive: false } });
          written += 1;
          if (written === 2) release();
          await bothWritten;
        });
      const results = await Promise.allSettled([deactivate(db, a.id), deactivate(other, b.id)]);
      expect(results.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
      const refused = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(String(refused.reason)).toMatch(/last active admin/);
      expect(await db.user.count({ where: { role: "ADMIN", isActive: true } })).toBe(1);
    });
  });

  describe("sessions end with the account's access", () => {
    test("deactivation ends every session of the account", async () => {
      const it = await makeDepartment(db);
      const staff = await makeStaff(db, it.department.id);
      await session(staff.id, 1);
      await session(staff.id, 2);
      await db.user.update({ where: { id: staff.id }, data: { isActive: false } });
      expect(await db.session.count({ where: { userId: staff.id } })).toBe(0);
    });

    test("a role change ends every session of the account", async () => {
      const it = await makeDepartment(db);
      await makeAdmin(db);
      const staff = await makeStaff(db, it.department.id);
      await session(staff.id, 3);
      await db.user.update({
        where: { id: staff.id },
        data: { role: "ADMIN", departmentId: null, employeeId: null },
      });
      expect(await db.session.count({ where: { userId: staff.id } })).toBe(0);
    });

    test("other changes, such as a new name, keep them", async () => {
      const student = await makeStudent(db);
      await session(student.id, 4);
      await db.user.update({ where: { id: student.id }, data: { fullName: "New Name" } });
      expect(await db.session.count({ where: { userId: student.id } })).toBe(1);
    });
  });
});
