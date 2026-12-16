import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";

/** Creates a Prisma client connected through the node-postgres driver adapter. */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export type DatabaseCheck = { ok: true; majorVersion: number } | { ok: false; message: string };

/**
 * Connects once and reports the PostgreSQL major version. Failure messages never
 * contain the connection URL or its password.
 */
export async function checkDatabase(connectionString: string): Promise<DatabaseCheck> {
  const client = createPrismaClient(connectionString);
  try {
    // server_version_num is an integer such as 180007 (PostgreSQL 18.7).
    const rows = await client.$queryRaw<{ version_num: number }[]>`
      SELECT current_setting('server_version_num')::int AS version_num`;
    const majorVersion = Math.floor(Number(rows[0]?.version_num) / 10_000);
    if (!Number.isInteger(majorVersion) || majorVersion <= 0) {
      return { ok: false, message: "Connected, but could not read the PostgreSQL version." };
    }
    return { ok: true, majorVersion };
  } catch (error) {
    return { ok: false, message: describeError(error, connectionString) };
  } finally {
    await client.$disconnect().catch(() => undefined);
  }
}

function describeError(error: unknown, connectionString: string): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "ETIMEDOUT") {
    return `Cannot reach PostgreSQL at ${safeHost(connectionString)}. Check that the PostgreSQL service is running.`;
  }

  const raw = error instanceof Error ? error.message : String(error);
  const password = safePassword(connectionString);
  let message = raw.replace(/postgres(ql)?:\/\/\S+/g, "<database url>");
  if (password) message = message.split(password).join("<password>");
  // Prisma puts a generic header first and the database's own message last, for example:
  // Raw query failed. Code: `28P01`. Message: `password authentication failed for user ...`
  const lines = message
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const detail = lines.at(-1) ?? "Unknown error";
  return /Message: `(.+)`$/.exec(detail)?.[1] ?? detail;
}

function safeHost(connectionString: string): string {
  try {
    return new URL(connectionString).host || "the configured host";
  } catch {
    return "the configured host";
  }
}

function safePassword(connectionString: string): string | undefined {
  try {
    return decodeURIComponent(new URL(connectionString).password) || undefined;
  } catch {
    return undefined;
  }
}
