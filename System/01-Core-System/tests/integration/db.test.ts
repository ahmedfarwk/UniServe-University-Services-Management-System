import { describe, expect, test } from "vitest";

import { checkDatabase, createPrismaClient } from "@/lib/db";

const testUrl = process.env.DATABASE_URL_TEST;

describe.skipIf(!testUrl)("database connection", () => {
  test("connects to the test database", async () => {
    const client = createPrismaClient(testUrl!);
    try {
      const rows = await client.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
      expect(rows[0]?.ok).toBe(1);
    } finally {
      await client.$disconnect();
    }
  });

  test("checkDatabase reports the PostgreSQL major version", async () => {
    const result = await checkDatabase(testUrl!);
    expect(result.ok).toBe(true);
    if (result.ok) {
      // A plain `expect.any(Number)` would also accept NaN, which hid a real bug.
      expect(Number.isInteger(result.majorVersion)).toBe(true);
      expect(result.majorVersion).toBeGreaterThanOrEqual(13);
    }
  });

  test("checkDatabase reports a wrong password without exposing the URL", async () => {
    const badUrl = testUrl!.replace(/:[^:@/]+@/, ":wrong-password-123@");
    const result = await checkDatabase(badUrl);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/authentication failed/i);
      expect(result.message).not.toContain("wrong-password-123");
    }
  }, 15_000);
});

test("checkDatabase explains when PostgreSQL is not reachable", async () => {
  const result = await checkDatabase("postgresql://someone:secret-xyz@localhost:5999/nowhere");
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.message).toBe(
      "Cannot reach PostgreSQL at localhost:5999. Check that the PostgreSQL service is running.",
    );
  }
}, 15_000);

test("DATABASE_URL_TEST is configured for integration tests", () => {
  expect(testUrl, "set DATABASE_URL_TEST in .env (see .env.example)").toBeTruthy();
});
