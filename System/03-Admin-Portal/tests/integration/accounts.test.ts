import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  changeRole,
  clearLockout,
  createAccount,
  resetPassword,
  setAccountActive,
} from "@/features/users/manage-accounts";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, validateSession } from "@/lib/auth/sessions";
import { signIn } from "@/lib/auth/sign-in";

import {
  actorOf,
  assignRequest,
  changeStatus,
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

process.env.PASSWORD_HASH_COST = "1024"; // honoured only under the test runner

const TEMP = "Harbour-Lantern-58";
const CLIENT = "local";
const noSleep = async () => undefined;

/** Account management (design §6.7, US-15), against PostgreSQL. */
describe.skipIf(!hasTestDatabase)("account management", () => {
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
    const student = await makeStudent(db);
    return { it, library, admin, staff, student };
  }

  const audits = (action: string) =>
    db.auditEvent.findMany({ where: { action }, orderBy: { id: "asc" } });

  const staffInput = (over: Record<string, string> = {}) => ({
    role: "STAFF",
    username: "mona.adel",
    fullName: "Mona Adel",
    employeeId: "EMP-501",
    departmentId: "",
    password: TEMP,
    ...over,
  });

  describe("creating staff and admin accounts", () => {
    test("a staff account: hashed temporary password, to change at first sign-in", async () => {
      const w = await world();
      const result = await createAccount(db, {
        actor: actorOf(w.admin),
        input: staffInput({ departmentId: String(w.it.department.id) }),
        clientKey: CLIENT,
      });
      expect(result).toMatchObject({ ok: true, username: "mona.adel" });
      const user = await db.user.findUniqueOrThrow({ where: { username: "mona.adel" } });
      expect(user).toMatchObject({
        role: "STAFF",
        fullName: "Mona Adel",
        employeeId: "EMP-501",
        departmentId: w.it.department.id,
        mustChangePassword: true,
        isActive: true,
      });
      expect(user.passwordHash).not.toContain(TEMP);
      expect(await verifyPassword(TEMP, user.passwordHash)).toBe(true);
      const [event] = await audits("ACCOUNT_CREATED");
      expect(event).toMatchObject({ actorId: w.admin.id, targetId: user.id });
      expect(JSON.stringify(event)).not.toContain(TEMP);
    });

    test("an admin account has no department or employee ID", async () => {
      const w = await world();
      const result = await createAccount(db, {
        actor: actorOf(w.admin),
        input: staffInput({ role: "ADMIN", username: "second.admin", departmentId: "7" }),
        clientKey: CLIENT,
      });
      expect(result.ok).toBe(true);
      const user = await db.user.findUniqueOrThrow({ where: { username: "second.admin" } });
      expect(user).toMatchObject({ role: "ADMIN", departmentId: null, employeeId: null });
    });

    test("the new account signs in with the temporary password and must change it", async () => {
      const w = await world();
      await createAccount(db, {
        actor: actorOf(w.admin),
        input: staffInput({ departmentId: String(w.it.department.id) }),
        clientKey: CLIENT,
      });
      const result = await signIn(db, {
        kind: "staff",
        identifier: "Mona.Adel",
        password: TEMP,
        clientKey: CLIENT,
        sleep: noSleep,
      });
      expect(result.ok && result.user.mustChangePassword).toBe(true);
    });

    test("a username or employee ID already in use, or an unknown department, is refused", async () => {
      const w = await world();
      const taken = await createAccount(db, {
        actor: actorOf(w.admin),
        input: staffInput({
          username: w.staff.username!.toUpperCase(),
          departmentId: String(w.it.department.id),
        }),
        clientKey: CLIENT,
      });
      expect(taken).toMatchObject({ ok: false, reason: "invalid" });
      expect(!taken.ok && "fieldErrors" in taken && taken.fieldErrors.username).toMatch(/taken/);

      const employee = await createAccount(db, {
        actor: actorOf(w.admin),
        input: staffInput({
          employeeId: w.staff.employeeId!.toLowerCase(),
          departmentId: String(w.it.department.id),
        }),
        clientKey: CLIENT,
      });
      expect(!employee.ok && "fieldErrors" in employee && employee.fieldErrors.employeeId).toMatch(
        /already/,
      );

      const nowhere = await createAccount(db, {
        actor: actorOf(w.admin),
        input: staffInput({ departmentId: "99999" }),
        clientKey: CLIENT,
      });
      expect(!nowhere.ok && "fieldErrors" in nowhere && nowhere.fieldErrors.departmentId).toMatch(
        /Choose/,
      );
      expect(await db.user.count({ where: { username: "mona.adel" } })).toBe(0);
      expect(await audits("ACCOUNT_CREATED")).toEqual([]);
    });

    test("two admins creating the same username at once: one account, one clear refusal", async () => {
      const w = await world();
      const other = await makeAdmin(db);
      const input = staffInput({ departmentId: String(w.it.department.id) });
      const results = await Promise.all([
        createAccount(db, { actor: actorOf(w.admin), input, clientKey: CLIENT }),
        createAccount(db, {
          actor: actorOf(other),
          input: { ...input, employeeId: "EMP-502" },
          clientKey: CLIENT,
        }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      const refused = results.find((r) => !r.ok)!;
      expect(!refused.ok && "fieldErrors" in refused && refused.fieldErrors.username).toMatch(
        /taken/,
      );
      expect(await db.user.count({ where: { username: "mona.adel" } })).toBe(1);
    });

    test("staff, students and inactive admins can't create accounts", async () => {
      const w = await world();
      const leaver = await makeAdmin(db);
      await db.user.update({ where: { id: leaver.id }, data: { isActive: false } });
      for (const actor of [w.staff, w.student, leaver]) {
        const result = await createAccount(db, {
          actor: actorOf(actor),
          input: staffInput({ role: "ADMIN" }),
          clientKey: CLIENT,
        });
        expect(result).toEqual({ ok: false, reason: "notAllowed" });
      }
      expect(await db.user.count({ where: { username: "mona.adel" } })).toBe(0);
    });
  });

  describe("resetting a password", () => {
    test("sets a temporary password and ends every session", async () => {
      const w = await world();
      await createSession(db, w.student.id);
      await createSession(db, w.student.id);
      const result = await resetPassword(db, {
        actor: actorOf(w.admin),
        userId: w.student.id,
        password: TEMP,
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, endedSessions: 2 });
      const user = await db.user.findUniqueOrThrow({ where: { id: w.student.id } });
      expect(user.mustChangePassword).toBe(true);
      expect(await verifyPassword(TEMP, user.passwordHash)).toBe(true);
      expect(await db.session.count({ where: { userId: w.student.id } })).toBe(0);
      const [event] = await audits("PASSWORD_RESET");
      expect(event).toMatchObject({ actorId: w.admin.id, targetId: w.student.id });
      expect(JSON.stringify(event)).not.toContain(TEMP);
    });

    test("the temporary password follows the password rules", async () => {
      const w = await world();
      const before = (await db.user.findUniqueOrThrow({ where: { id: w.staff.id } })).passwordHash;
      for (const password of ["short", "iloveyou", w.staff.username!, ""]) {
        const result = await resetPassword(db, {
          actor: actorOf(w.admin),
          userId: w.staff.id,
          password,
          clientKey: CLIENT,
        });
        expect(result).toMatchObject({ ok: false, reason: "invalid" });
      }
      expect((await db.user.findUniqueOrThrow({ where: { id: w.staff.id } })).passwordHash).toBe(
        before,
      );
    });

    test("an admin can't reset their own password here, and staff can't reset anyone's", async () => {
      const w = await world();
      expect(
        await resetPassword(db, {
          actor: actorOf(w.admin),
          userId: w.admin.id,
          password: TEMP,
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "self" });
      expect(
        await resetPassword(db, {
          actor: actorOf(w.staff),
          userId: w.student.id,
          password: TEMP,
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "notAllowed" });
    });

    test("a sign-in that checked the old password while the reset ran gets no session", async () => {
      const w = await world();
      const OLD = "Willow-Copper-Kettle";
      await db.user.update({
        where: { id: w.staff.id },
        data: { passwordHash: await hashPassword(OLD) },
      });
      const result = await signIn(db, {
        kind: "staff",
        identifier: w.staff.username!,
        password: OLD,
        clientKey: CLIENT,
        sleep: noSleep,
        afterPasswordCheck: async () => {
          await resetPassword(db, {
            actor: actorOf(w.admin),
            userId: w.staff.id,
            password: TEMP,
            clientKey: CLIENT,
          });
        },
      });
      expect(result).toEqual({ ok: false, reason: "invalid" });
      expect(await db.session.count({ where: { userId: w.staff.id } })).toBe(0);
    });
  });

  describe("deactivating and activating", () => {
    test("a staff member: open requests unassigned on the timeline, sessions ended", async () => {
      const w = await world();
      const open = await makeRequest(db, w.student.id, w.it.service.id);
      const done = await makeRequest(db, w.student.id, w.it.service.id);
      for (const r of [open, done]) {
        await assignRequest(db, r.id, { by: w.admin.id, to: w.staff.id });
      }
      await changeStatus(db, done.id, { by: w.staff.id, from: "PENDING", to: "IN_PROGRESS" });
      await changeStatus(db, done.id, { by: w.staff.id, from: "IN_PROGRESS", to: "COMPLETED" });
      const { token } = await createSession(db, w.staff.id);

      const result = await setAccountActive(db, {
        actor: actorOf(w.admin),
        userId: w.staff.id,
        active: false,
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, endedSessions: 1, unassigned: 1 });
      expect(await validateSession(db, token)).toBeNull();
      const after = await db.serviceRequest.findMany({ orderBy: { id: "asc" } });
      expect(after.map((r) => r.assignedStaffId)).toEqual([null, w.staff.id]);
      const unassigned = await db.requestStatusHistory.findMany({
        where: { requestId: open.id, kind: "UNASSIGNED" },
      });
      expect(unassigned).toMatchObject([{ changedById: w.admin.id }]);
      expect(await audits("USER_DEACTIVATED")).toMatchObject([
        { actorId: w.admin.id, targetId: w.staff.id },
      ]);

      const again = await setAccountActive(db, {
        actor: actorOf(w.admin),
        userId: w.staff.id,
        active: true,
        clientKey: CLIENT,
      });
      expect(again).toEqual({ ok: true, endedSessions: 0, unassigned: 0 });
      expect((await db.user.findUniqueOrThrow({ where: { id: w.staff.id } })).isActive).toBe(true);
      expect(await audits("USER_ACTIVATED")).toHaveLength(1);
    });

    test("a deactivated account can't sign in", async () => {
      const w = await world();
      await db.user.update({
        where: { id: w.staff.id },
        data: { passwordHash: await hashPassword(TEMP) },
      });
      await setAccountActive(db, {
        actor: actorOf(w.admin),
        userId: w.staff.id,
        active: false,
        clientKey: CLIENT,
      });
      const result = await signIn(db, {
        kind: "staff",
        identifier: w.staff.username!,
        password: TEMP,
        clientKey: CLIENT,
        sleep: noSleep,
      });
      expect(result).toEqual({ ok: false, reason: "invalid" });
    });

    test("an admin can't deactivate themselves; the last active admin stays", async () => {
      const w = await world();
      expect(
        await setAccountActive(db, {
          actor: actorOf(w.admin),
          userId: w.admin.id,
          active: false,
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "self" });
    });

    test("two admins deactivating each other at once leave one active admin", async () => {
      const w = await world();
      const other = await makeAdmin(db);
      const results = await Promise.all([
        setAccountActive(db, {
          actor: actorOf(w.admin),
          userId: other.id,
          active: false,
          clientKey: CLIENT,
        }),
        setAccountActive(db, {
          actor: actorOf(other),
          userId: w.admin.id,
          active: false,
          clientKey: CLIENT,
        }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      // The second either finds itself deactivated or would remove the last admin.
      expect(results.find((r) => !r.ok)).toMatchObject({ ok: false });
      expect(await db.user.count({ where: { role: "ADMIN", isActive: true } })).toBe(1);
    });

    test("deactivating an account that's already inactive changes nothing", async () => {
      const w = await world();
      await setAccountActive(db, {
        actor: actorOf(w.admin),
        userId: w.student.id,
        active: false,
        clientKey: CLIENT,
      });
      expect(
        await setAccountActive(db, {
          actor: actorOf(w.admin),
          userId: w.student.id,
          active: false,
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "unchanged" });
      expect(await audits("USER_DEACTIVATED")).toHaveLength(1);
    });

    test("a failure part-way leaves everything as it was", async () => {
      const w = await world();
      const open = await makeRequest(db, w.student.id, w.it.service.id);
      await assignRequest(db, open.id, { by: w.admin.id, to: w.staff.id });
      await createSession(db, w.staff.id);
      await expect(
        setAccountActive(db, {
          actor: actorOf(w.admin),
          userId: w.staff.id,
          active: false,
          clientKey: CLIENT,
          beforeCommit: async () => {
            throw new Error("power cut");
          },
        }),
      ).rejects.toThrow("power cut");
      expect((await db.user.findUniqueOrThrow({ where: { id: w.staff.id } })).isActive).toBe(true);
      expect(
        (await db.serviceRequest.findUniqueOrThrow({ where: { id: open.id } })).assignedStaffId,
      ).toBe(w.staff.id);
      expect(await db.session.count({ where: { userId: w.staff.id } })).toBe(1);
      expect(await audits("USER_DEACTIVATED")).toEqual([]);
    });

    test("doesn't deadlock with an admin's status change notifying the staff member", async () => {
      // Security review (B8): a status change holds the request, then notifies its assignee,
      // whose foreign key needs a KEY SHARE lock on their account. The deactivation holds the
      // account and waits for the request. Its account lock must not block that KEY SHARE.
      const w = await world();
      const open = await makeRequest(db, w.student.id, w.it.service.id);
      await assignRequest(db, open.id, { by: w.admin.id, to: w.staff.id });
      const other = createTestClient();
      try {
        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        let holding!: () => void;
        const isHolding = new Promise<void>((resolve) => (holding = resolve));
        const statusChange = other.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "ServiceRequest" WHERE "id" = ${open.id} FOR NO KEY UPDATE`;
            holding();
            await held;
            await tx.notification.create({
              data: { userId: w.staff.id, requestId: open.id, message: "Your request moved." },
            });
          },
          { timeout: 20_000 },
        );
        await isHolding;
        const deactivation = setAccountActive(db, {
          actor: actorOf(w.admin),
          userId: w.staff.id,
          active: false,
          clientKey: CLIENT,
        });
        // Let the deactivation reach the request and wait there, then notify.
        await new Promise((resolve) => setTimeout(resolve, 500));
        release();
        const [first, second] = await Promise.allSettled([statusChange, deactivation]);
        expect(first.status).toBe("fulfilled");
        expect(second).toEqual({
          status: "fulfilled",
          value: { ok: true, endedSessions: 0, unassigned: 1 },
        });
      } finally {
        await other.$disconnect();
      }
    });

    test("staff and students can't deactivate anyone", async () => {
      const w = await world();
      for (const actor of [w.staff, w.student]) {
        expect(
          await setAccountActive(db, {
            actor: actorOf(actor),
            userId: w.admin.id,
            active: false,
            clientKey: CLIENT,
          }),
        ).toEqual({ ok: false, reason: "notAllowed" });
      }
    });
  });

  describe("the acting admin", () => {
    test("still on a temporary password, can't change accounts", async () => {
      // Security review (B8): another admin reset this admin's password after their page
      // loaded; the action must not go through on the old session's say-so.
      const w = await world();
      await makeAdmin(db);
      await db.user.update({ where: { id: w.admin.id }, data: { mustChangePassword: true } });
      expect(
        await setAccountActive(db, {
          actor: actorOf(w.admin),
          userId: w.staff.id,
          active: false,
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "notAllowed" });
      expect(
        await clearLockout(db, { actor: actorOf(w.admin), userId: w.staff.id, clientKey: CLIENT }),
      ).toEqual({
        ok: false,
        reason: "notAllowed",
      });
      expect((await db.user.findUniqueOrThrow({ where: { id: w.staff.id } })).isActive).toBe(true);
    });
  });

  describe("changing a role", () => {
    test("staff to admin: department and employee ID cleared, open requests unassigned", async () => {
      const w = await world();
      const open = await makeRequest(db, w.student.id, w.it.service.id);
      await assignRequest(db, open.id, { by: w.admin.id, to: w.staff.id });
      await createSession(db, w.staff.id);
      const result = await changeRole(db, {
        actor: actorOf(w.admin),
        userId: w.staff.id,
        input: { role: "ADMIN" },
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, endedSessions: 1, unassigned: 1 });
      expect(await db.user.findUniqueOrThrow({ where: { id: w.staff.id } })).toMatchObject({
        role: "ADMIN",
        departmentId: null,
        employeeId: null,
      });
      expect(
        (await db.serviceRequest.findUniqueOrThrow({ where: { id: open.id } })).assignedStaffId,
      ).toBeNull();
      expect(await audits("ROLE_CHANGED")).toMatchObject([{ targetId: w.staff.id }]);
    });

    test("admin to staff: needs a real department and an unused employee ID", async () => {
      const w = await world();
      const other = await makeAdmin(db);
      const bad = await changeRole(db, {
        actor: actorOf(w.admin),
        userId: other.id,
        input: { role: "STAFF", departmentId: "99999", employeeId: w.staff.employeeId! },
        clientKey: CLIENT,
      });
      expect(bad).toMatchObject({ ok: false, reason: "invalid" });
      const errors = !bad.ok && "fieldErrors" in bad ? bad.fieldErrors : {};
      expect(Object.keys(errors).toSorted()).toEqual(["departmentId"]);

      const taken = await changeRole(db, {
        actor: actorOf(w.admin),
        userId: other.id,
        input: {
          role: "STAFF",
          departmentId: String(w.library.department.id),
          employeeId: w.staff.employeeId!,
        },
        clientKey: CLIENT,
      });
      expect(!taken.ok && "fieldErrors" in taken && taken.fieldErrors.employeeId).toMatch(
        /already/,
      );
      expect((await db.user.findUniqueOrThrow({ where: { id: other.id } })).role).toBe("ADMIN");

      const good = await changeRole(db, {
        actor: actorOf(w.admin),
        userId: other.id,
        input: {
          role: "STAFF",
          departmentId: String(w.library.department.id),
          employeeId: "emp-900",
        },
        clientKey: CLIENT,
      });
      expect(good).toEqual({ ok: true, endedSessions: 0, unassigned: 0 });
      expect(await db.user.findUniqueOrThrow({ where: { id: other.id } })).toMatchObject({
        role: "STAFF",
        departmentId: w.library.department.id,
        employeeId: "EMP-900",
      });
    });

    test("never a student's role, never one's own, never the last admin's", async () => {
      const w = await world();
      expect(
        await changeRole(db, {
          actor: actorOf(w.admin),
          userId: w.student.id,
          input: { role: "ADMIN" },
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "notAllowed" });
      expect(
        await changeRole(db, {
          actor: actorOf(w.admin),
          userId: w.admin.id,
          input: { role: "STAFF", departmentId: String(w.it.department.id), employeeId: "E-1" },
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "self" });
      // Staff can't promote themselves or anyone.
      expect(
        await changeRole(db, {
          actor: actorOf(w.staff),
          userId: w.staff.id,
          input: { role: "ADMIN" },
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "notAllowed" });
      expect((await db.user.findUniqueOrThrow({ where: { id: w.staff.id } })).role).toBe("STAFF");
    });

    test("the same role again changes nothing", async () => {
      const w = await world();
      expect(
        await changeRole(db, {
          actor: actorOf(w.admin),
          userId: w.staff.id,
          input: { role: "STAFF", departmentId: String(w.library.department.id), employeeId: "X1" },
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "unchanged" });
      expect((await db.user.findUniqueOrThrow({ where: { id: w.staff.id } })).departmentId).toBe(
        w.it.department.id,
      );
    });

    test("two admins demoting each other at once leave one active admin", async () => {
      const w = await world();
      const other = await makeAdmin(db);
      const toStaff = (n: string) => ({
        role: "STAFF",
        departmentId: String(w.it.department.id),
        employeeId: `EMP-D${n}`,
      });
      const results = await Promise.all([
        changeRole(db, {
          actor: actorOf(w.admin),
          userId: other.id,
          input: toStaff("1"),
          clientKey: CLIENT,
        }),
        changeRole(db, {
          actor: actorOf(other),
          userId: w.admin.id,
          input: toStaff("2"),
          clientKey: CLIENT,
        }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await db.user.count({ where: { role: "ADMIN", isActive: true } })).toBe(1);
    });
  });

  describe("clearing a sign-in lockout", () => {
    test("removes the failed attempts from every client, so sign-in works again", async () => {
      const w = await world();
      await db.user.update({
        where: { id: w.staff.id },
        data: { passwordHash: await hashPassword(TEMP) },
      });
      for (let i = 0; i < 5; i += 1) {
        await signIn(db, {
          kind: "staff",
          identifier: w.staff.username!,
          password: "wrong-password-here",
          clientKey: CLIENT,
          sleep: noSleep,
        });
      }
      await db.loginAttempt.create({
        data: { kind: "SIGN_IN", identifier: `staff:${w.staff.username!}`, clientKey: "10.0.0.9" },
      });
      const blocked = await signIn(db, {
        kind: "staff",
        identifier: w.staff.username!,
        password: TEMP,
        clientKey: CLIENT,
        sleep: noSleep,
      });
      expect(blocked).toEqual({ ok: false, reason: "blocked" });

      const result = await clearLockout(db, {
        actor: actorOf(w.admin),
        userId: w.staff.id,
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, cleared: 6 });
      expect(await audits("LOCKOUT_CLEARED")).toMatchObject([
        { actorId: w.admin.id, targetId: w.staff.id },
      ]);
      const after = await signIn(db, {
        kind: "staff",
        identifier: w.staff.username!,
        password: TEMP,
        clientKey: CLIENT,
        sleep: noSleep,
      });
      expect(after.ok).toBe(true);
    });

    test("only for others, only by an admin", async () => {
      const w = await world();
      expect(
        await clearLockout(db, { actor: actorOf(w.staff), userId: w.staff.id, clientKey: CLIENT }),
      ).toEqual({ ok: false, reason: "notAllowed" });
      expect(
        await clearLockout(db, { actor: actorOf(w.admin), userId: w.admin.id, clientKey: CLIENT }),
      ).toEqual({ ok: false, reason: "self" });
      expect(
        await clearLockout(db, { actor: actorOf(w.admin), userId: "nobody", clientKey: CLIENT }),
      ).toEqual({ ok: false, reason: "notFound" });
    });
  });
});
