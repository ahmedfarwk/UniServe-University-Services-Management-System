import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";

import { makeDepartment, makeRequest, makeStudent } from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

/**
 * The database's own floor under service management (design §5, B9): whatever the app does,
 * a category never holds two services of one name in any letter case, names are stored
 * trimmed, services are never deleted, and a service with requests keeps its category.
 */
describe.skipIf(!hasTestDatabase)("service guards in the database", () => {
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

  test("one name per category, whatever the letter case", async () => {
    const it = await makeDepartment(db, "IT Services");
    await expect(
      db.service.create({
        data: {
          name: it.service.name.toUpperCase(),
          description: "The same service again.",
          categoryId: it.category.id,
        },
      }),
    ).rejects.toThrow(/Service_category_name_ci_key|Unique constraint/);
  });

  test("the same name in another category is allowed", async () => {
    const it = await makeDepartment(db, "IT Services");
    const library = await makeDepartment(db, "Library");
    await expect(
      db.service.create({
        data: { name: it.service.name, description: "Elsewhere.", categoryId: library.category.id },
      }),
    ).resolves.toBeTruthy();
  });

  test("a renamed service can't take another's name either", async () => {
    const it = await makeDepartment(db, "IT Services");
    await expect(
      db.service.update({
        where: { id: it.service.id },
        data: { name: it.locationService.name.toLowerCase() },
      }),
    ).rejects.toThrow(/Service_category_name_ci_key|Unique constraint/);
  });

  test("names are stored trimmed", async () => {
    const it = await makeDepartment(db, "IT Services");
    await expect(
      db.service.update({ where: { id: it.service.id }, data: { name: " Padded name " } }),
    ).rejects.toThrow(/Service_name_trimmed_check/);
  });

  test("a service is never deleted, with or without requests", async () => {
    const it = await makeDepartment(db, "IT Services");
    await expect(db.service.delete({ where: { id: it.locationService.id } })).rejects.toThrow();
    expect(await db.service.count({ where: { id: it.locationService.id } })).toBe(1);
  });

  test("a service with requests keeps its category", async () => {
    const it = await makeDepartment(db, "IT Services");
    const library = await makeDepartment(db, "Library");
    const student = await makeStudent(db);
    await makeRequest(db, student.id, it.service.id);
    await expect(
      db.service.update({
        where: { id: it.service.id },
        data: { categoryId: library.category.id },
      }),
    ).rejects.toThrow(/category can't change once it has requests/);
  });
});
