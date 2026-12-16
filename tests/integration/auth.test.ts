import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { registerStudent } from "@/lib/auth/register";
import {
  createSession,
  revokeSession,
  revokeUserSessions,
  SESSION_MS,
  validateSession,
} from "@/lib/auth/sessions";
import { signIn } from "@/lib/auth/sign-in";
import { hashSessionToken } from "@/lib/auth/token";

import { makeDepartment } from "../support/fixtures";
import { atFullCost, fillPasswordQueue } from "../support/password-queue";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

process.env.PASSWORD_HASH_COST = "1024"; // honoured only under the test runner

const PASSWORD = "lantern-orbit-figs";
const CLIENT = "local";
const noSleep = async () => undefined;

describe.skipIf(!hasTestDatabase)("authentication against PostgreSQL", () => {
  let db: PrismaClient;
  let seq = 0;

  beforeAll(() => {
    db = createTestClient();
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await resetTables(db);
  });

  async function student({ active = true, recordActive = true, mustChange = false } = {}) {
    const studentCode = `2026${String(++seq).padStart(4, "0")}`;
    await db.studentRecord.create({
      data: { studentCode, fullName: `Student ${seq}`, isActive: recordActive },
    });
    return db.user.create({
      data: {
        role: "STUDENT",
        fullName: `Student ${seq}`,
        studentCode,
        isActive: active,
        mustChangePassword: mustChange,
        passwordHash: await hashPassword(PASSWORD),
      },
    });
  }

  async function worker(role: "STAFF" | "ADMIN", { active = true, mustChange = false } = {}) {
    const n = ++seq;
    const departmentId =
      role === "STAFF" ? (await makeDepartment(db, `Dept ${n}`)).department.id : null;
    return db.user.create({
      data: {
        role,
        fullName: `${role} ${n}`,
        username: `${role.toLowerCase()}.${n}`,
        employeeId: role === "STAFF" ? `EMP-${n}` : null,
        departmentId,
        isActive: active,
        mustChangePassword: mustChange,
        passwordHash: await hashPassword(PASSWORD),
      },
    });
  }

  const asStudent = (identifier: string, password = PASSWORD) =>
    signIn(db, { kind: "student", identifier, password, clientKey: CLIENT, sleep: noSleep });
  const asStaff = (identifier: string, password = PASSWORD) =>
    signIn(db, { kind: "staff", identifier, password, clientKey: CLIENT, sleep: noSleep });

  describe("sign-in", () => {
    test("a student signs in with their student code, in any letter case and with spaces", async () => {
      const s = await student();
      const result = await asStudent(` ${s.studentCode!.toLowerCase()} `);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.user).toMatchObject({ id: s.id, role: "STUDENT" });
      expect(await validateSession(db, result.token)).toMatchObject({ id: s.id });
    });

    test("staff and admins sign in with their username", async () => {
      for (const role of ["STAFF", "ADMIN"] as const) {
        const u = await worker(role);
        const result = await asStaff(u.username!.toUpperCase());
        expect(result).toMatchObject({ ok: true, user: { id: u.id, role } });
      }
    });

    test("a wrong password fails for every role with the same answer", async () => {
      const s = await student();
      const staff = await worker("STAFF");
      const admin = await worker("ADMIN");
      expect(await asStudent(s.studentCode!, "wrong-password-1")).toEqual({
        ok: false,
        reason: "invalid",
      });
      expect(await asStaff(staff.username!, "wrong-password-1")).toEqual({
        ok: false,
        reason: "invalid",
      });
      expect(await asStaff(admin.username!, "wrong-password-1")).toEqual({
        ok: false,
        reason: "invalid",
      });
    });

    test("unknown, inactive and wrong-role accounts get exactly the same answer", async () => {
      const inactive = await student({ active: false });
      const closedRecord = await student({ recordActive: false });
      const staff = await worker("STAFF");
      const inactiveStaff = await worker("STAFF", { active: false });
      const results = [
        await asStudent("99999999"),
        await asStaff("nobody.here"),
        await asStudent(inactive.studentCode!),
        await asStudent(closedRecord.studentCode!),
        await asStaff(inactiveStaff.username!),
        // A staff member's username typed on the Student tab is never looked up as a username.
        await asStudent(staff.username!),
      ];
      for (const r of results) expect(r).toEqual({ ok: false, reason: "invalid" });
    });

    test("empty fields are refused without touching the database", async () => {
      expect(await asStudent("   ", PASSWORD)).toEqual({ ok: false, reason: "invalid" });
      expect(await asStudent("20260001", "")).toEqual({ ok: false, reason: "invalid" });
      expect(await db.loginAttempt.count()).toBe(0);
    });

    test("a temporary password signs in but is flagged, so only Change password opens", async () => {
      const u = await worker("STAFF", { mustChange: true });
      const result = await asStaff(u.username!);
      expect(result).toMatchObject({ ok: true, user: { mustChangePassword: true } });
    });

    test("an outdated hash is upgraded on a successful sign-in", async () => {
      const s = await student();
      process.env.PASSWORD_HASH_COST = "512";
      await db.user.update({
        where: { id: s.id },
        data: { passwordHash: await hashPassword(PASSWORD) },
      });
      process.env.PASSWORD_HASH_COST = "1024";
      expect((await asStudent(s.studentCode!)).ok).toBe(true);
      const after = await db.user.findUniqueOrThrow({ where: { id: s.id } });
      expect(after.passwordHash).toMatch(/^scrypt\$1024\$/);
      expect(await verifyPassword(PASSWORD, after.passwordHash)).toBe(true);
      expect(
        await db.auditEvent.count({ where: { action: "PASSWORD_REHASHED", targetId: s.id } }),
      ).toBe(1);
    });

    test("a hash upgrade by another sign-in in between doesn't make a correct password wrong", async () => {
      const s = await student();
      // Another sign-in upgrades the same password's hash after this one checked it.
      const upgradeMeanwhile = async () => {
        await db.user.update({
          where: { id: s.id },
          data: { passwordHash: await hashPassword(PASSWORD) },
        });
      };
      const result = await signIn(db, {
        kind: "student",
        identifier: s.studentCode!,
        password: PASSWORD,
        clientKey: CLIENT,
        sleep: noSleep,
        afterPasswordCheck: upgradeMeanwhile,
      });
      expect(result.ok).toBe(true);
      expect(await db.auditEvent.count({ where: { action: "SIGN_IN_FAILED" } })).toBe(0);
    });

    test("a password changed in between still refuses the old one", async () => {
      const s = await student();
      const changeMeanwhile = async () => {
        await db.user.update({
          where: { id: s.id },
          data: { passwordHash: await hashPassword("another-password-entirely") },
        });
      };
      const result = await signIn(db, {
        kind: "student",
        identifier: s.studentCode!,
        password: PASSWORD,
        clientKey: CLIENT,
        sleep: noSleep,
        afterPasswordCheck: changeMeanwhile,
      });
      expect(result).toEqual({ ok: false, reason: "invalid" });
      expect(await db.session.count({ where: { userId: s.id } })).toBe(0);
    });

    test("right after a hash-cost change, simultaneous sign-ins to one account all succeed", async () => {
      const s = await student();
      process.env.PASSWORD_HASH_COST = "512";
      await db.user.update({
        where: { id: s.id },
        data: { passwordHash: await hashPassword(PASSWORD) },
      });
      process.env.PASSWORD_HASH_COST = "1024";
      const results = await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          signIn(db, {
            kind: "student",
            identifier: s.studentCode!,
            password: PASSWORD,
            clientKey: `198.51.100.${i + 1}`,
            sleep: noSleep,
          }),
        ),
      );
      expect(results.map((r) => (r.ok ? "ok" : r.reason))).toEqual(Array(12).fill("ok"));
      expect(await db.auditEvent.count({ where: { action: "SIGN_IN_FAILED" } })).toBe(0);
      const after = await db.user.findUniqueOrThrow({ where: { id: s.id } });
      expect(after.passwordHash).toMatch(/^scrypt\$1024\$/);
    });

    test("signing in ends the session behind any cookie already present", async () => {
      const s = await student();
      const first = await asStudent(s.studentCode!);
      if (!first.ok) throw new Error("expected success");
      const second = await signIn(db, {
        kind: "student",
        identifier: s.studentCode!,
        password: PASSWORD,
        clientKey: CLIENT,
        previousToken: first.token,
        sleep: noSleep,
      });
      expect(second.ok).toBe(true);
      expect(await validateSession(db, first.token)).toBeNull();
    });
  });

  describe("throttling", () => {
    test("five failures block the identifier for this client, even with the right password", async () => {
      const s = await student();
      for (let i = 0; i < 5; i += 1) {
        expect(await asStudent(s.studentCode!, "wrong-password-1")).toEqual({
          ok: false,
          reason: "invalid",
        });
      }
      expect(await asStudent(s.studentCode!)).toEqual({ ok: false, reason: "blocked" });
      expect(await db.auditEvent.count({ where: { action: "SIGN_IN_BLOCKED" } })).toBe(1);
    });

    test("repeated attempts while blocked are audited once per block, not once each (audit flood)", async () => {
      const s = await student();
      for (let i = 0; i < 5; i += 1) await asStudent(s.studentCode!, "wrong-password-1");
      for (let i = 0; i < 30; i += 1) {
        expect(await asStudent(s.studentCode!)).toEqual({ ok: false, reason: "blocked" });
      }
      expect(await db.auditEvent.count({ where: { action: "SIGN_IN_BLOCKED" } })).toBe(1);
    });

    test("a staff username equal to a student code is a different identifier (A3)", async () => {
      const s = await student();
      const u = await worker("STAFF");
      // Usernames may be all digits, like a student code.
      await db.user.update({
        where: { id: u.id },
        data: { username: s.studentCode!.toLowerCase() },
      });
      for (let i = 0; i < 5; i += 1)
        await asStaff(s.studentCode!.toLowerCase(), "wrong-password-1");
      expect(await asStaff(s.studentCode!.toLowerCase())).toEqual({ ok: false, reason: "blocked" });
      // The student with that code is not locked out by guesses at the staff account.
      expect((await asStudent(s.studentCode!)).ok).toBe(true);
    });

    test("the block is per client key: another address can still sign in", async () => {
      const s = await student();
      for (let i = 0; i < 5; i += 1) await asStudent(s.studentCode!, "wrong-password-1");
      const elsewhere = await signIn(db, {
        kind: "student",
        identifier: s.studentCode!,
        password: PASSWORD,
        clientKey: "10.0.0.7",
        sleep: noSleep,
      });
      expect(elsewhere.ok).toBe(true);
    });

    test("the block ends 15 minutes after the fifth failure", async () => {
      const s = await student();
      const longAgo = new Date(Date.now() - 16 * 60_000);
      await db.loginAttempt.createMany({
        data: Array.from({ length: 5 }, () => ({
          kind: "SIGN_IN",
          identifier: `student:${s.studentCode!}`,
          clientKey: CLIENT,
          createdAt: longAgo,
        })),
      });
      expect((await asStudent(s.studentCode!)).ok).toBe(true);
    });

    test("parallel guesses can't slip past the count", async () => {
      const s = await student();
      const results = await Promise.all(
        Array.from({ length: 12 }, () => asStudent(s.studentCode!, "wrong-password-1")),
      );
      expect(results.filter((r) => !r.ok && r.reason === "invalid")).toHaveLength(5);
      expect(results.filter((r) => !r.ok && r.reason === "blocked")).toHaveLength(7);
    });

    // The server checks at most 2 passwords at once and queues 20 more (design §3.1), so 20
    // sign-ins at the same moment always fit.
    test("many correct sign-ins to one account at the same moment all succeed (no deadlock)", async () => {
      const s = await student();
      // One person on many devices at once. (From one device, attempts still running count as
      // failures, so more than 5 at once are rightly paused; that is tested separately.)
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          signIn(db, {
            kind: "student",
            identifier: s.studentCode!,
            password: PASSWORD,
            clientKey: `192.0.2.${i + 1}`,
            sleep: noSleep,
          }),
        ),
      );
      expect(results.map((r) => (r.ok ? "ok" : r.reason))).toEqual(Array(20).fill("ok"));
    });

    test("when the password queue is full, a correct password gets 'busy', never 'wrong', and no guess is counted", async () => {
      const s = await student();
      // Fill the queue: 2 hashes running and 20 waiting, each at full cost.
      const filling = fillPasswordQueue();
      const result = await asStudent(s.studentCode!);
      await filling;

      expect(result).toEqual({ ok: false, reason: "busy" });
      expect(
        await db.loginAttempt.count({ where: { identifier: `student:${s.studentCode!}` } }),
      ).toBe(0);
      expect(await db.auditEvent.count({ where: { action: "SIGN_IN_FAILED" } })).toBe(0);
      expect((await asStudent(s.studentCode!)).ok).toBe(true);
    });

    test("a burst larger than the queue never reports a correct password as wrong", async () => {
      const s = await student();
      // At full cost the 40 checks overlap, so the queue really overflows. The whole burst runs
      // at that cost, so no sign-in upgrades the hash under the others.
      const fullCostHash = await atFullCost(() => hashPassword(PASSWORD));
      await db.user.update({ where: { id: s.id }, data: { passwordHash: fullCostHash } });
      const previousCost = process.env.PASSWORD_HASH_COST;
      process.env.PASSWORD_HASH_COST = String(2 ** 17);
      const results = await Promise.all(
        Array.from({ length: 40 }, (_, i) =>
          signIn(db, {
            kind: "student",
            identifier: s.studentCode!,
            password: PASSWORD,
            clientKey: `198.51.100.${i + 1}`,
            sleep: noSleep,
          }),
        ),
      ).finally(() => {
        process.env.PASSWORD_HASH_COST = previousCost;
      });
      const reasons = results.map((r) => (r.ok ? "ok" : r.reason));
      expect(new Set(reasons)).toEqual(new Set(["ok", "busy"]));
      expect(await db.auditEvent.count({ where: { action: "SIGN_IN_FAILED" } })).toBe(0);
      expect(
        await db.loginAttempt.count({
          where: { identifier: `student:${s.studentCode!}`, succeeded: false },
        }),
      ).toBe(0);
    }, 60_000);

    test("a successful sign-in clears the identifier's failures", async () => {
      const s = await student();
      for (let i = 0; i < 4; i += 1) await asStudent(s.studentCode!, "wrong-password-1");
      expect((await asStudent(s.studentCode!)).ok).toBe(true);
      for (let i = 0; i < 4; i += 1) await asStudent(s.studentCode!, "wrong-password-1");
      expect((await asStudent(s.studentCode!)).ok).toBe(true);
    });

    test("from 20 failures for one identifier, every attempt from anywhere is slowed down", async () => {
      const u = await worker("STAFF");
      await db.loginAttempt.createMany({
        data: Array.from({ length: 20 }, (_, i) => ({
          kind: "SIGN_IN",
          identifier: `staff:${u.username!}`,
          clientKey: `10.0.${i}.1`,
        })),
      });
      const waits: number[] = [];
      await signIn(db, {
        kind: "staff",
        identifier: u.username!,
        password: PASSWORD,
        clientKey: "10.9.9.9",
        sleep: async (ms) => void waits.push(ms),
      });
      expect(waits[0]).toBeGreaterThan(0);
    });

    test("an identifier that names no account is never stored, only a keyed hash of it", async () => {
      await asStaff("x".repeat(400));
      const row = await db.loginAttempt.findFirstOrThrow();
      expect(row.identifier).toMatch(/^unknown:[0-9a-f]{56}$/);
    });
  });

  // Security audit F13: someone may type their password into the identifier field.
  describe("what a failed sign-in keeps", () => {
    /** Every stored text a sign-in or registration can write, for one search. */
    async function storedText() {
      const [events, attempts] = await Promise.all([
        db.auditEvent.findMany({ select: { detail: true, clientKey: true } }),
        db.loginAttempt.findMany({ select: { identifier: true, clientKey: true } }),
      ]);
      return JSON.stringify([events, attempts]).toLowerCase();
    }

    test("a password typed as the identifier is never stored, for staff or students", async () => {
      await asStaff("Copper Meadow Violin 42", "wrong-password-1");
      await asStudent("COPPERMEADOW42", "wrong-password-1");
      const stored = await storedText();
      expect(stored).not.toContain("copper meadow violin");
      expect(stored).not.toContain("coppermeadow42");
      // The failures still count, and are still audited.
      expect(await db.loginAttempt.count()).toBe(2);
      const failed = await db.auditEvent.findMany({ where: { action: "SIGN_IN_FAILED" } });
      expect(failed.map((e) => e.detail)).toEqual(["unknown account", "unknown account"]);
    });

    test("an identifier that names no account is still locked out after five failures", async () => {
      for (let i = 0; i < 5; i += 1) await asStaff("no.such.person", "wrong-password-1");
      expect(await asStaff("no.such.person")).toEqual({ ok: false, reason: "blocked" });
      // Another unknown identifier isn't.
      expect(await asStaff("no.such.other")).toEqual({ ok: false, reason: "invalid" });
      const blocked = await db.auditEvent.findFirstOrThrow({
        where: { action: "SIGN_IN_BLOCKED" },
      });
      expect(blocked.detail).toMatch(/^unknown:[0-9a-f]{56}$/);
    });

    test("a failure for a real account still names the account", async () => {
      const u = await worker("STAFF");
      await asStaff(u.username!.toUpperCase(), "wrong-password-1");
      const failed = await db.auditEvent.findFirstOrThrow({ where: { action: "SIGN_IN_FAILED" } });
      expect(failed).toMatchObject({ detail: u.username, targetId: u.id });
      const attempt = await db.loginAttempt.findFirstOrThrow();
      expect(attempt.identifier).toBe(`staff:${u.username!}`);
    });
  });

  describe("sessions", () => {
    test("last a fixed 7 days and are stored only as a hash", async () => {
      const s = await student();
      const { token, expiresAt } = await createSession(db, s.id);
      expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(SESSION_MS - 5_000);
      const row = await db.session.findFirstOrThrow();
      expect(row.id).toBe(hashSessionToken(token));
      expect(row.id).not.toBe(token);
    });

    test("an expired session is refused and removed", async () => {
      const s = await student();
      const { token } = await createSession(db, s.id);
      await db.session.update({
        where: { id: hashSessionToken(token) },
        // Age the whole session: the database requires expiresAt > createdAt.
        data: { createdAt: new Date(Date.now() - 2000), expiresAt: new Date(Date.now() - 1000) },
      });
      expect(await validateSession(db, token)).toBeNull();
      expect(await db.session.count()).toBe(0);
    });

    test("a malformed or unknown token is refused", async () => {
      expect(await validateSession(db, "not-a-token")).toBeNull();
      expect(await validateSession(db, "a".repeat(43))).toBeNull();
      expect(await validateSession(db, undefined)).toBeNull();
    });

    test("role, department and active state are read fresh on every request", async () => {
      const u = await worker("STAFF");
      const { token } = await createSession(db, u.id);
      await db.user.update({ where: { id: u.id }, data: { isActive: false } });
      expect(await validateSession(db, token)).toBeNull();
    });

    test("closing a student's university record ends their sessions", async () => {
      const s = await student();
      const { token } = await createSession(db, s.id);
      await db.studentRecord.update({
        where: { studentCode: s.studentCode! },
        data: { isActive: false },
      });
      expect(await validateSession(db, token)).toBeNull();
    });

    test("a record closed and reopened doesn't bring back the sessions it ended (SFR-20)", async () => {
      const s = await student();
      const { token } = await createSession(db, s.id);
      const other = await student();
      const kept = await createSession(db, other.id);
      // Closed and reopened before the session is used again.
      for (const isActive of [false, true]) {
        await db.studentRecord.update({
          where: { studentCode: s.studentCode! },
          data: { isActive },
        });
      }
      expect(await db.session.count({ where: { userId: s.id } })).toBe(0);
      expect(await validateSession(db, token)).toBeNull();
      // Nobody else's sessions end.
      expect(await validateSession(db, kept.token)).not.toBeNull();
    });

    test("a record closed while the password is checked gets no session (SFR-20 race)", async () => {
      const s = await student();
      const result = await signIn(db, {
        kind: "student",
        identifier: s.studentCode!,
        password: PASSWORD,
        clientKey: CLIENT,
        sleep: noSleep,
        afterPasswordCheck: async () => {
          await db.studentRecord.update({
            where: { studentCode: s.studentCode! },
            data: { isActive: false },
          });
        },
      });
      expect(result).toEqual({ ok: false, reason: "invalid" });
      expect(await db.session.count({ where: { userId: s.id } })).toBe(0);
    });

    test("logout revokes one session; revoking a user ends all of theirs", async () => {
      const s = await student();
      const a = await createSession(db, s.id);
      const b = await createSession(db, s.id);
      await revokeSession(db, a.token);
      expect(await validateSession(db, a.token)).toBeNull();
      expect(await validateSession(db, b.token)).not.toBeNull();
      await revokeUserSessions(db, s.id);
      expect(await validateSession(db, b.token)).toBeNull();
    });
  });

  describe("student registration", () => {
    async function freeRecord(isActive = true) {
      const studentCode = `2030${String(++seq).padStart(4, "0")}`;
      return db.studentRecord.create({
        data: { studentCode, fullName: `Free Student ${seq}`, isActive },
      });
    }
    const register = (
      studentCode: string,
      password = PASSWORD,
      confirmPassword = password,
      clientKey = CLIENT,
    ) => registerStudent(db, { studentCode, password, confirmPassword, clientKey });

    test("invalid forms are audited, but one client can't fill the log with them (audit flood)", async () => {
      for (let i = 0; i < 50; i += 1) {
        const result = await register(`BAD-${i}`, "short");
        expect(result).toMatchObject({ ok: false, reason: "invalid" });
      }
      expect(await db.auditEvent.count({ where: { action: "REGISTER_INVALID" } })).toBe(20);
      // Another client is still recorded.
      await register("BAD-X", "short", "short", "198.51.100.77");
      expect(await db.auditEvent.count({ where: { action: "REGISTER_INVALID" } })).toBe(21);
    });

    test("a valid, active, unregistered code creates the account with the university's name", async () => {
      const record = await freeRecord();
      const result = await register(` ${record.studentCode} `);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const user = await db.user.findUniqueOrThrow({ where: { studentCode: record.studentCode } });
      expect(user).toMatchObject({
        role: "STUDENT",
        fullName: record.fullName,
        mustChangePassword: false,
      });
      expect(await verifyPassword(PASSWORD, user.passwordHash)).toBe(true);
      expect(await validateSession(db, result.token)).toMatchObject({ id: user.id });
      expect(
        await db.auditEvent.count({ where: { action: "REGISTERED", targetId: user.id } }),
      ).toBe(1);
    });

    test("unknown, inactive and already-registered codes all get the same refusal", async () => {
      const inactive = await freeRecord(false);
      const taken = await student();
      for (const code of ["20999999", inactive.studentCode, taken.studentCode!]) {
        expect(await register(code)).toEqual({ ok: false, reason: "rejected" });
      }
      expect(await db.user.count({ where: { studentCode: inactive.studentCode } })).toBe(0);
    });

    test("a code that isn't a university record is never stored, valid form or not", async () => {
      // A password typed into the code field: invalid form, then a valid one.
      await register("COPPERMEADOW42", "short");
      await register("COPPERMEADOW42");
      const inactive = await freeRecord(false);
      await register(inactive.studentCode);
      const [events, attempts] = await Promise.all([
        db.auditEvent.findMany({ select: { action: true, detail: true } }),
        db.loginAttempt.findMany({ select: { identifier: true } }),
      ]);
      expect(JSON.stringify([events, attempts])).not.toContain("COPPERMEADOW42");
      expect(events).toEqual(
        expect.arrayContaining([
          { action: "REGISTER_INVALID", detail: "unknown code" },
          { action: "REGISTER_FAILED", detail: "unknown code" },
          // A real record's code is kept: it names the record.
          { action: "REGISTER_FAILED", detail: inactive.studentCode },
        ]),
      );
    });

    test("registering the same code twice fails the second time", async () => {
      const record = await freeRecord();
      expect((await register(record.studentCode)).ok).toBe(true);
      expect(await register(record.studentCode, "another-good-phrase")).toEqual({
        ok: false,
        reason: "rejected",
      });
    });

    test("concurrent registrations for one code create exactly one account", async () => {
      const record = await freeRecord();
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) => register(record.studentCode, `distinct-phrase-${i}x`)),
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok && r.reason === "rejected")).toHaveLength(5);
      expect(await db.user.count({ where: { studentCode: record.studentCode } })).toBe(1);
    });

    test("field rules are checked first and explained per field", async () => {
      const record = await freeRecord();
      expect(await register("ab")).toMatchObject({
        ok: false,
        reason: "invalid",
        fieldErrors: { studentCode: expect.any(String) },
      });
      expect(await register("2026-0001!")).toMatchObject({
        reason: "invalid",
        fieldErrors: { studentCode: expect.any(String) },
      });
      expect(await register(record.studentCode, "short")).toMatchObject({
        fieldErrors: { password: expect.stringMatching(/8 characters/) },
      });
      expect(await register(record.studentCode, "password1")).toMatchObject({
        fieldErrors: { password: expect.stringMatching(/too common/) },
      });
      expect(await register(record.studentCode, record.studentCode)).toMatchObject({
        fieldErrors: { password: expect.stringMatching(/student code/) },
      });
      expect(await register(record.studentCode, PASSWORD, "something-else")).toMatchObject({
        fieldErrors: { confirmPassword: expect.stringMatching(/match/) },
      });
      expect(await db.user.count()).toBe(0);
    });

    test("ten failed registrations from one client pause further attempts", async () => {
      for (let i = 0; i < 10; i += 1) expect((await register(`2098000${i}`)).ok).toBe(false);
      const record = await freeRecord();
      expect(await register(record.studentCode)).toEqual({ ok: false, reason: "blocked" });
      expect((await register(record.studentCode, PASSWORD, PASSWORD, "10.1.1.1")).ok).toBe(true);
    });

    test("every attempt is audited, and no password ever reaches the audit log or attempts table", async () => {
      const record = await freeRecord();
      await register("20990000", PASSWORD);
      await register(record.studentCode, PASSWORD);
      await asStudent(record.studentCode, "typed-wrong-secret");
      const events = await db.auditEvent.findMany();
      expect(events.map((e) => e.action)).toEqual(
        expect.arrayContaining(["REGISTER_FAILED", "REGISTERED", "SIGN_IN_FAILED"]),
      );
      const stored = JSON.stringify([events, await db.loginAttempt.findMany()]);
      expect(stored).not.toContain(PASSWORD);
      expect(stored).not.toContain("typed-wrong-secret");
    });
  });
});
