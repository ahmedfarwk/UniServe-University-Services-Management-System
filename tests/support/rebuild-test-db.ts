import { execFileSync } from "node:child_process";
import pg from "pg";

/**
 * Drops and recreates the test database's `public` schema, then runs
 * `prisma migrate deploy`. Callers pass a URL already checked by testDatabaseUrl().
 */
export async function rebuildTestDatabase(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("CREATE SCHEMA public");
  } finally {
    await client.end();
  }
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    // prisma.config.ts reads DATABASE_URL; point it at the test database for this child only.
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
    shell: process.platform === "win32",
  });
}
