import { createPrismaClient } from "@/lib/db";
import type { PrismaClient } from "@/generated/prisma/client";

import { testDatabaseUrl } from "./test-database-url";

export const hasTestDatabase = Boolean(process.env.DATABASE_URL_TEST);

export function createTestClient(): PrismaClient {
  const url = testDatabaseUrl();
  if (!url) throw new Error("DATABASE_URL_TEST is not set.");
  return createPrismaClient(url);
}

const TABLES = [
  "Notification",
  "Comment",
  "RequestStatusHistory",
  "ServiceRequest",
  "Service",
  "ServiceCategory",
  "Session",
  "User",
  "Department",
  "StudentRecord",
  "LoginAttempt",
  "AuditEvent",
];

/**
 * Empties every table in the test database. TRUNCATE skips the no-delete row triggers, and
 * the kept tables refuse it unless the transaction allows it (migration
 * 20261215160000_security_hardening), which only this reset does.
 */
export async function resetTables(db: PrismaClient): Promise<void> {
  const list = TABLES.map((t) => `"${t}"`).join(", ");
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL uniserve.allow_truncate = 'on'`);
    await tx.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
    await tx.$executeRawUnsafe(`ALTER SEQUENCE request_number_seq RESTART WITH 1`);
  });
}
