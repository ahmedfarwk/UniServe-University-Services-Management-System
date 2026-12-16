import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { changePassword } from "@/lib/auth/change-password";
import { hashPassword, needsRehash, verifyPassword } from "@/lib/auth/password";
import { createSession, validateSession } from "@/lib/auth/sessions";
import { signIn } from "@/lib/auth/sign-in";
import { hashSessionToken } from "@/lib/auth/token";

import { fillPasswordQueue } from "../support/password-queue";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

process.env.PASSWORD_HASH_COST = "1024"; // honoured only under the test runner

const OLD = "lantern-orbit-figs";
const NEW = "copper-meadow-violin";
const CLIENT = "local";
const noSleep = async () => undefined;

describe.skipIf(!hasTestDatabase)("changing a password against PostgreSQL", () => {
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

  async function student({ mustChange = false } = {}) {
    const studentCode = `2027${String(++seq).padStart(4, "0")}`;
    await db.studentRecord.create({ data: { studentCode, fullName: `Student ${seq}` } });
    return db.user.create({
      data: {
        role: "STUDENT",
        fullName: `Student ${seq}`,
        studentCode,
        mustChangePassword: mustChange,
        passwordHash: await hashPassword(OLD),
      },
    });
  }

  async function admin({ mustChange = false } = {}) {
    const n = ++seq;
    return db.user.create({
      data: {
        role: "ADMIN",
        fullName: `Admin ${n}`,
        username: `admin.${n}`,
        mustChangePassword: mustChange,
        passwordHash: await hashPassword(OLD),
      },
    });
  }

  /** A signed-in browser: its session id (what the page knows) and its cookie token. */
  async function browser(userId: string) {
    const { token } = await createSession(db, userId);
    return { token, sessionId: hashSessionToken(token) };
  }

  const change = (
    userId: string,
    sessionId: string,
    fields: Partial<{ currentPassword: string; newPassword: string; confirmPassword: string }> = {},
    clientKey = CLIENT,
  ) =>
    changePassword(db, {
      userId,
      sessionId,
      currentPassword: OLD,
      newPassword: NEW,
      confirmPassword: fields.newPassword ?? NEW,
      clientKey,
      sleep: noSleep,
      ...fields,
    });

  const studentSignIn = (code: string, password: string, clientKey = "203.0.113.9") =>
    signIn(db, { kind: "student", identifier: code, password, clientKey, sleep: noSleep });

  test("a student changes their password: the old one stops working and the new one works", async () => {
    const s = await student();
    const here = await browser(s.id);
    const result = await change(s.id, here.sessionId);
    expect(result).toMatchObject({ ok: true, role: "STUDENT" });

    expect((await studentSignIn(s.studentCode!, OLD)).ok).toBe(false);
    expect((await studentSignIn(s.studentCode!, NEW)).ok).toBe(true);
    const stored = await db.user.findUniqueOrThrow({ where: { id: s.id } });
    expect(needsRehash(stored.passwordHash)).toBe(false);
  });

  test("every other session ends, and this browser gets a fresh session in place of its old one", async () => {
    const s = await student();
    const here = await browser(s.id);
    const phone = await browser(s.id);
    const laptop = await browser(s.id);
    const result = await change(s.id, here.sessionId);
    if (!result.ok) throw new Error(result.reason);

    expect(await validateSession(db, phone.token)).toBeNull();
    expect(await validateSession(db, laptop.token)).toBeNull();
    expect(await validateSession(db, here.token)).toBeNull();
    expect((await validateSession(db, result.token))?.id).toBe(s.id);
    expect(await db.session.count({ where: { userId: s.id } })).toBe(1);
    expect(result.endedSessions).toBe(2);
  });

  test("a temporary password is replaced and the account is free to use every page", async () => {
    const a = await admin({ mustChange: true });
    const here = await browser(a.id);
    const result = await change(a.id, here.sessionId);
    if (!result.ok) throw new Error(result.reason);
    expect(result).toMatchObject({ role: "ADMIN", wasTemporary: true });
    expect((await validateSession(db, result.token))?.mustChangePassword).toBe(false);
  });

  test("the change is audited with who and where, and never with a password", async () => {
    const s = await student({ mustChange: true });
    const here = await browser(s.id);
    await browser(s.id);
    await change(s.id, here.sessionId);
    const events = await db.auditEvent.findMany({ where: { action: "PASSWORD_CHANGED" } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ actorId: s.id, targetId: s.id, clientKey: CLIENT });
    expect(events[0]?.detail).toBe("temporary; 1 other session ended");
    const everything = JSON.stringify(await db.auditEvent.findMany());
    expect(everything).not.toContain(OLD);
    expect(everything).not.toContain(NEW);
  });

  test("a wrong current password changes nothing and is recorded as a failed attempt", async () => {
    const s = await student();
    const here = await browser(s.id);
    const other = await browser(s.id);
    expect(await change(s.id, here.sessionId, { currentPassword: "not-my-password" })).toEqual({
      ok: false,
      reason: "incorrect",
    });
    expect(
      await verifyPassword(
        OLD,
        (await db.user.findUniqueOrThrow({ where: { id: s.id } })).passwordHash,
      ),
    ).toBe(true);
    expect(await validateSession(db, other.token)).not.toBeNull();
    expect(await validateSession(db, here.token)).not.toBeNull();
    expect(
      await db.auditEvent.count({ where: { action: "PASSWORD_CHANGE_FAILED", actorId: s.id } }),
    ).toBe(1);
    const everything = JSON.stringify(await db.auditEvent.findMany());
    expect(everything).not.toContain("not-my-password");
  });

  test("five wrong current passwords pause both changing the password and signing in from that client", async () => {
    const s = await student();
    const here = await browser(s.id);
    for (let i = 0; i < 5; i += 1) {
      expect(await change(s.id, here.sessionId, { currentPassword: `wrong-${i}-guess` })).toEqual({
        ok: false,
        reason: "incorrect",
      });
    }
    expect(await change(s.id, here.sessionId)).toEqual({ ok: false, reason: "blocked" });
    // Someone guessing with a stolen session loses it: a new address can't continue with it.
    expect(await validateSession(db, here.token)).toBeNull();
    expect(await studentSignIn(s.studentCode!, OLD, CLIENT)).toEqual({
      ok: false,
      reason: "blocked",
    });
    expect((await studentSignIn(s.studentCode!, OLD, "203.0.113.50")).ok).toBe(true);
    expect(await db.auditEvent.count({ where: { action: "PASSWORD_CHANGE_BLOCKED" } })).toBe(1);
  });

  test("when the password queue is full, the change answers 'busy', not 'wrong password', and counts no guess", async () => {
    const s = await student();
    const here = await browser(s.id);
    const filling = fillPasswordQueue();
    const result = await change(s.id, here.sessionId);
    await filling;

    expect(result).toEqual({ ok: false, reason: "busy" });
    expect(
      await db.loginAttempt.count({ where: { identifier: `student:${s.studentCode!}` } }),
    ).toBe(0);
    expect(await db.auditEvent.count({ where: { action: "PASSWORD_CHANGE_FAILED" } })).toBe(0);
    expect(
      await verifyPassword(
        OLD,
        (await db.user.findUniqueOrThrow({ where: { id: s.id } })).passwordHash,
      ),
    ).toBe(true);
  });

  test("field problems are reported without checking the current password or counting an attempt", async () => {
    const s = await student();
    const here = await browser(s.id);
    const result = await change(s.id, here.sessionId, {
      currentPassword: "not-my-password",
      newPassword: "password1",
    });
    expect(result).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: { newPassword: expect.stringMatching(/too common/) },
    });
    expect(await db.loginAttempt.count()).toBe(0);
    expect(
      (await change(s.id, here.sessionId, { confirmPassword: "copper-meadow-viola" })).ok,
    ).toBe(false);
    expect((await change(s.id, here.sessionId, { newPassword: s.studentCode! })).ok).toBe(false);
  });

  test("two browsers changing one password at the same moment: one wins, the other is signed out", async () => {
    const s = await student();
    const first = await browser(s.id);
    const second = await browser(s.id);
    const results = await Promise.all([
      change(s.id, first.sessionId, { newPassword: "copper-meadow-violin" }),
      change(s.id, second.sessionId, { newPassword: "harbor-thistle-quilt" }),
    ]);
    const outcomes = results.map((r) => (r.ok ? "changed" : r.reason)).toSorted();
    expect(outcomes).toEqual(["changed", "stale"]);

    const winner = results[0].ok ? "copper-meadow-violin" : "harbor-thistle-quilt";
    const loser = results[0].ok ? "harbor-thistle-quilt" : "copper-meadow-violin";
    const stored = (await db.user.findUniqueOrThrow({ where: { id: s.id } })).passwordHash;
    expect(await verifyPassword(winner, stored)).toBe(true);
    expect(await verifyPassword(loser, stored)).toBe(false);
    expect(await db.session.count({ where: { userId: s.id } })).toBe(1);
    expect(await db.auditEvent.count({ where: { action: "PASSWORD_CHANGED" } })).toBe(1);
  });

  test("many changes from one browser at the same moment change the password exactly once", async () => {
    const s = await student();
    const here = await browser(s.id);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => change(s.id, here.sessionId)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.auditEvent.count({ where: { action: "PASSWORD_CHANGED" } })).toBe(1);
  });

  test("sign-ins with the old password still running when it changes get no session", async () => {
    const s = await student();
    const here = await browser(s.id);
    const signIns = Array.from({ length: 30 }, (_, i) =>
      studentSignIn(s.studentCode!, OLD, `198.18.0.${i + 1}`),
    );
    const changed = await change(s.id, here.sessionId);
    if (!changed.ok) throw new Error(changed.reason);
    await Promise.all(signIns);
    // Only the session the change itself issued may remain.
    const left = await db.session.findMany({ where: { userId: s.id }, select: { id: true } });
    expect(left.map((x) => x.id)).toEqual([hashSessionToken(changed.token)]);
  });

  test("a session that ended meanwhile (signed out, or a password reset) makes the change stale", async () => {
    const s = await student();
    const gone = await browser(s.id);
    await db.session.delete({ where: { id: gone.sessionId } });
    expect(await change(s.id, gone.sessionId)).toEqual({ ok: false, reason: "stale" });
    expect(
      await verifyPassword(
        OLD,
        (await db.user.findUniqueOrThrow({ where: { id: s.id } })).passwordHash,
      ),
    ).toBe(true);
  });

  test("another user's session can't be used to change this password", async () => {
    const s = await student();
    const someoneElse = await student();
    const theirs = await browser(someoneElse.id);
    expect(await change(s.id, theirs.sessionId)).toEqual({ ok: false, reason: "stale" });
    expect(
      await verifyPassword(
        OLD,
        (await db.user.findUniqueOrThrow({ where: { id: s.id } })).passwordHash,
      ),
    ).toBe(true);
  });

  test("a deactivated account can't change its password", async () => {
    const s = await student();
    const here = await browser(s.id);
    await db.user.update({ where: { id: s.id }, data: { isActive: false } });
    expect(await change(s.id, here.sessionId)).toEqual({ ok: false, reason: "stale" });
  });
  test("a sign-in upgrading the hash in between doesn't end the change as stale", async () => {
    const s = await student();
    const { token, sessionId } = await browser(s.id);
    const result = await changePassword(db, {
      userId: s.id,
      sessionId,
      currentPassword: OLD,
      newPassword: NEW,
      confirmPassword: NEW,
      clientKey: CLIENT,
      sleep: noSleep,
      afterPasswordCheck: async () => {
        await db.user.update({
          where: { id: s.id },
          data: { passwordHash: await hashPassword(OLD) },
        });
      },
    });
    expect(result.ok).toBe(true);
    const after = await db.user.findUniqueOrThrow({ where: { id: s.id } });
    expect(await verifyPassword(NEW, after.passwordHash)).toBe(true);
    expect(await validateSession(db, token)).toBeNull(); // replaced by a fresh session
  });

  test("a real password change in between still makes it stale and ends the session", async () => {
    const s = await student();
    const { token, sessionId } = await browser(s.id);
    const result = await changePassword(db, {
      userId: s.id,
      sessionId,
      currentPassword: OLD,
      newPassword: NEW,
      confirmPassword: NEW,
      clientKey: CLIENT,
      sleep: noSleep,
      afterPasswordCheck: async () => {
        await db.user.update({
          where: { id: s.id },
          data: { passwordHash: await hashPassword("someone-else-chose-this") },
        });
      },
    });
    expect(result).toEqual({ ok: false, reason: "stale" });
    expect(await validateSession(db, token)).toBeNull();
    const after = await db.user.findUniqueOrThrow({ where: { id: s.id } });
    expect(await verifyPassword("someone-else-chose-this", after.passwordHash)).toBe(true);
  });

  test("a record closed while the password is checked ends the change with no new session", async () => {
    const s = await student();
    const { sessionId } = await browser(s.id);
    const result = await changePassword(db, {
      userId: s.id,
      sessionId,
      currentPassword: OLD,
      newPassword: NEW,
      confirmPassword: NEW,
      clientKey: CLIENT,
      sleep: noSleep,
      afterPasswordCheck: async () => {
        await db.studentRecord.update({
          where: { studentCode: s.studentCode! },
          data: { isActive: false },
        });
      },
    });
    expect(result).toEqual({ ok: false, reason: "stale" });
    expect(await db.session.count({ where: { userId: s.id } })).toBe(0);
    // The password didn't change either.
    const row = await db.user.findUniqueOrThrow({ where: { id: s.id } });
    expect(await verifyPassword(OLD, row.passwordHash)).toBe(true);
  });

  test("an old password refused as stale never clears the sign-in failures of the account", async () => {
    const s = await student();
    const { sessionId } = await browser(s.id);
    // Earlier wrong guesses at this account's sign-in.
    await db.loginAttempt.createMany({
      data: [1, 2, 3].map(() => ({
        kind: "SIGN_IN" as const,
        identifier: `student:${s.studentCode!}`,
        clientKey: "elsewhere",
        succeeded: false,
      })),
    });
    const result = await changePassword(db, {
      userId: s.id,
      sessionId,
      currentPassword: OLD,
      newPassword: NEW,
      confirmPassword: NEW,
      clientKey: CLIENT,
      sleep: noSleep,
      afterPasswordCheck: async () => {
        await db.user.update({
          where: { id: s.id },
          data: { passwordHash: await hashPassword("an-admin-reset-this") },
        });
      },
    });
    expect(result).toEqual({ ok: false, reason: "stale" });
    expect(
      await db.loginAttempt.count({
        where: { kind: "SIGN_IN", identifier: `student:${s.studentCode!}`, clientKey: "elsewhere" },
      }),
    ).toBe(3);
  });
});
