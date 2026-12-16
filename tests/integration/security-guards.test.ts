import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";

import { makeAdmin, makeDepartment, makeRequest, makeStudent } from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

/** The tables whose rows are never deleted (init migration), and so never emptied either. */
const KEPT = ["ServiceRequest", "RequestStatusHistory", "Comment", "AuditEvent", "User", "Service"];

/**
 * Final security hardening: the database's floor under the data it keeps for good. Rows of
 * the kept tables can't be deleted one by one (init migration); TRUNCATE skips row triggers,
 * so it is refused on its own unless a session deliberately allows it (only the test reset
 * does), and a password is never stored as anything but a scrypt hash.
 */
describe.skipIf(!hasTestDatabase)("security guards in the database", () => {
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

  test.each(KEPT)("TRUNCATE of %s is refused, and nothing is emptied", async (table) => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    await makeRequest(db, student.id, it.service.id);
    const before = await db.serviceRequest.count();

    await expect(db.$executeRawUnsafe(`TRUNCATE "${table}" CASCADE`)).rejects.toThrow(
      /never emptied/,
    );
    expect(await db.serviceRequest.count()).toBe(before);
    expect(await db.user.count()).toBeGreaterThan(0);
  });

  test("a TRUNCATE that reaches a kept table through CASCADE is refused too", async () => {
    const it = await makeDepartment(db, "IT Services");
    const student = await makeStudent(db);
    await makeRequest(db, student.id, it.service.id);
    await expect(db.$executeRawUnsafe(`TRUNCATE "Department" CASCADE`)).rejects.toThrow(
      /never emptied/,
    );
    expect(await db.serviceRequest.count()).toBe(1);
  });

  test("a session that deliberately allows it, inside its own transaction, can empty them", async () => {
    await makeDepartment(db, "IT Services");
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL uniserve.allow_truncate = 'on'`);
      await tx.$executeRawUnsafe(`TRUNCATE "Service" CASCADE`);
    });
    expect(await db.service.count()).toBe(0);
    // The permission ended with that transaction.
    await makeDepartment(db, "Library");
    await expect(db.$executeRawUnsafe(`TRUNCATE "Service" CASCADE`)).rejects.toThrow(
      /never emptied/,
    );
  });

  test("a password is stored only as a whole scrypt hash, on insert and on update", async () => {
    const make = (passwordHash: string) =>
      db.user.create({
        data: { role: "ADMIN", fullName: "Plain Text", username: "plain.text", passwordHash },
      });
    for (const bad of [
      "correct horse battery staple",
      "scrypt$correct horse battery staple",
      "scrypt$x",
      "scrypt$131072$8$1$c2FsdA==",
      "scrypt$131072$8$1$c2FsdA==$not base64!",
    ]) {
      await expect(make(bad)).rejects.toThrow(/User_password_hash_check|check constraint/);
    }
    const user = await make("scrypt$131072$8$1$c2FsdA==$aGFzaA==");
    await expect(
      db.user.update({ where: { id: user.id }, data: { passwordHash: "scrypt$hunter2" } }),
    ).rejects.toThrow(/User_password_hash_check|check constraint/);
  });

  test("the database refuses a session for a student whose record is closed", async () => {
    const student = await makeStudent(db);
    await db.studentRecord.update({
      where: { studentCode: student.studentCode! },
      data: { isActive: false },
    });
    await expect(
      db.session.create({
        data: { id: "a".repeat(64), userId: student.id, expiresAt: new Date(Date.now() + 60_000) },
      }),
    ).rejects.toThrow(/record is closed/);
  });

  test("the migration gives old sign-in attempts their kind, and keeps no identifier that names nothing", async () => {
    const student = await makeStudent(db);
    const admin = await makeAdmin(db);
    const rows = [
      { kind: "SIGN_IN" as const, identifier: student.studentCode! },
      { kind: "SIGN_IN" as const, identifier: admin.username! },
      { kind: "SIGN_IN" as const, identifier: "nobody-at-all" },
      { kind: "SIGN_IN" as const, identifier: `staff:${admin.username!}` },
      { kind: "REGISTER" as const, identifier: student.studentCode! },
      { kind: "REGISTER" as const, identifier: "HUNTER2PASS" },
    ];
    await db.loginAttempt.createMany({ data: rows.map((r) => ({ ...r, clientKey: "local" })) });
    const sql = readFileSync(
      join(process.cwd(), "prisma/migrations/20261215160000_security_hardening/migration.sql"),
      "utf8",
    );
    const block = sql.split("-- BEGIN prefix-login-attempts")[1]!.split("-- END")[0]!;
    await db.$executeRawUnsafe(block);
    const after = await db.loginAttempt.findMany({
      orderBy: { id: "asc" },
      select: { kind: true, identifier: true },
    });
    expect(after).toEqual([
      { kind: "SIGN_IN", identifier: `student:${student.studentCode!}` },
      { kind: "SIGN_IN", identifier: `staff:${admin.username!}` },
      { kind: "SIGN_IN", identifier: "unknown:legacy" },
      { kind: "SIGN_IN", identifier: `staff:${admin.username!}` },
      { kind: "REGISTER", identifier: student.studentCode! },
      { kind: "REGISTER", identifier: "unknown code" },
    ]);
  });
});
