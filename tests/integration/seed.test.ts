import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { verifyPassword } from "@/lib/auth/password";

import { SAMPLE_REQUESTS } from "../../prisma/seed/data";
import { assertSeedAllowed, runSeed } from "../../prisma/seed/run";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

process.env.PASSWORD_HASH_COST = "1024"; // honoured only under the test runner
const DEMO_PASSWORD = "Demo-Password-2026";

describe("seed safety", () => {
  test("refuses production, HTTPS deployments and a missing demo password", () => {
    const ok = {
      NODE_ENV: "development",
      APP_URL: "http://localhost:3000",
      SEED_DEMO_PASSWORD: DEMO_PASSWORD,
    };
    expect(assertSeedAllowed(ok)).toBe(DEMO_PASSWORD);
    expect(() => assertSeedAllowed({ ...ok, NODE_ENV: "production" })).toThrow(/production/);
    expect(() => assertSeedAllowed({ ...ok, APP_URL: "https://uniserve.example.edu" })).toThrow(
      /HTTPS/,
    );
    expect(() => assertSeedAllowed({ ...ok, SEED_DEMO_PASSWORD: undefined })).toThrow(
      /SEED_DEMO_PASSWORD/,
    );
    expect(() => assertSeedAllowed({ ...ok, SEED_DEMO_PASSWORD: "short" })).toThrow(
      /12 characters/,
    );
  });
});

describe.skipIf(!hasTestDatabase)("seed data", () => {
  const db = hasTestDatabase ? createTestClient() : (undefined as never);

  beforeAll(async () => {
    await resetTables(db);
    await runSeed(db, { demoPassword: DEMO_PASSWORD });
  }, 120_000);

  afterAll(async () => {
    await db?.$disconnect();
  });

  test("creates the catalogue: 4 departments, 4 categories, 15 active services and 1 inactive", async () => {
    expect(await db.department.count()).toBe(4);
    expect(await db.serviceCategory.count()).toBe(4);
    expect(await db.service.count({ where: { isActive: true } })).toBe(15);
    expect(await db.service.count({ where: { isActive: false } })).toBe(1);
    const maintenance = await db.service.findMany({
      where: { category: { name: "Maintenance Services" }, isActive: true },
    });
    expect(maintenance).toHaveLength(4);
    expect(maintenance.every((s) => s.requiresLocation)).toBe(true);
    expect(await db.service.count({ where: { requiresLocation: true } })).toBe(4);
  });

  test("creates 12 student records: 2 registered, 9 free to register, 1 inactive", async () => {
    const records = await db.studentRecord.findMany({ include: { user: true } });
    expect(records).toHaveLength(12);
    expect(records.filter((r) => r.user)).toHaveLength(2);
    expect(records.filter((r) => !r.user && r.isActive)).toHaveLength(9);
    const inactive = records.filter((r) => !r.isActive);
    expect(inactive).toHaveLength(1);
    expect(inactive[0]!.user).toBeNull();
  });

  test("creates the demo accounts with the demo password, hashed", async () => {
    const users = await db.user.findMany({
      orderBy: [{ role: "asc" }, { username: "asc" }, { studentCode: "asc" }],
    });
    expect(users.map((u) => u.studentCode ?? u.username)).toEqual([
      "20231001",
      "20231002",
      "affairs.staff",
      "complaints.staff",
      "it.staff",
      "it.staff2",
      "maintenance.staff",
      "admin",
    ]);
    for (const user of users) {
      expect(user.passwordHash).not.toContain(DEMO_PASSWORD);
      expect(user.mustChangePassword).toBe(false);
      expect(user.isActive).toBe(true);
    }
    const admin = users.find((u) => u.username === "admin")!;
    expect(await verifyPassword(DEMO_PASSWORD, admin.passwordHash)).toBe(true);
    const student = users.find((u) => u.studentCode === "20231001")!;
    expect(await verifyPassword(DEMO_PASSWORD, student.passwordHash)).toBe(true);
    expect(student.fullName).toBe(
      (await db.studentRecord.findUnique({ where: { studentCode: "20231001" } }))!.fullName,
    );
  });

  test("every department has staff, and IT has two staff members", async () => {
    const departments = await db.department.findMany({ include: { staff: true } });
    for (const d of departments) expect(d.staff.length).toBeGreaterThan(0);
    expect(departments.find((d) => d.name === "IT Services")!.staff).toHaveLength(2);
  });

  test("creates about 12 sample requests covering every status and department", async () => {
    const requests = await db.serviceRequest.findMany({
      include: { service: { include: { category: true } }, history: { orderBy: { id: "asc" } } },
    });
    expect(requests.length).toBeGreaterThanOrEqual(10);
    expect(new Set(requests.map((r) => r.status))).toEqual(
      new Set(["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"]),
    );
    expect(new Set(requests.map((r) => r.service.category.departmentId)).size).toBe(4);
    for (const r of requests) {
      expect(r.history[0]).toMatchObject({
        kind: "CREATED",
        newStatus: "PENDING",
        changedById: r.studentId,
      });
      const statusRows = r.history.filter((h) => h.kind === "STATUS_CHANGED");
      expect(statusRows.at(-1)?.newStatus ?? "PENDING").toBe(r.status);
      if (r.status === "REJECTED") expect(r.rejectionReason).toBeTruthy();
    }
  });

  test("sample requests have comments and notifications, and admins get no notifications", async () => {
    expect(await db.comment.count()).toBeGreaterThan(0);
    expect(await db.notification.count()).toBeGreaterThan(0);
    expect(await db.notification.count({ where: { isRead: false } })).toBeGreaterThan(0);
    expect(await db.notification.count({ where: { user: { role: "ADMIN" } } })).toBe(0);
  });

  test("running the seed again changes nothing", async () => {
    const snapshot = async () => ({
      users: await db.user.findMany({
        select: { id: true, passwordHash: true },
        orderBy: { id: "asc" },
      }),
      requests: await db.serviceRequest.findMany({
        select: { requestNumber: true },
        orderBy: { id: "asc" },
      }),
      counts: await Promise.all([
        db.department.count(),
        db.service.count(),
        db.studentRecord.count(),
        db.comment.count(),
        db.notification.count(),
        db.requestStatusHistory.count(),
      ]),
    });
    const before = await snapshot();
    await runSeed(db, { demoPassword: DEMO_PASSWORD });
    expect(await snapshot()).toEqual(before);
  }, 60_000);

  test("two seed runs at the same moment don't duplicate anything", async () => {
    await resetTables(db);
    await Promise.all([
      runSeed(db, { demoPassword: DEMO_PASSWORD }),
      runSeed(db, { demoPassword: DEMO_PASSWORD }),
    ]);
    expect(await db.user.count()).toBe(8);
    expect(await db.service.count()).toBe(16);
    expect(await db.serviceRequest.count()).toBe(SAMPLE_REQUESTS.length);
  }, 120_000);
});
