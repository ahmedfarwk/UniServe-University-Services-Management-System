import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { config } from "dotenv";

import { rebuildTestDatabase } from "../support/rebuild-test-db";
import { testDatabaseUrl } from "../support/test-database-url";

/**
 * Rebuilds and seeds the dedicated test database for the end-to-end run. The app under
 * test is started on it too (playwright.config.ts), so the main database is never used.
 */
export default async function globalSetup() {
  config({ quiet: true });
  const url = testDatabaseUrl();
  if (!url)
    throw new Error("End-to-end tests need DATABASE_URL_TEST (a database ending in _test).");
  await rebuildTestDatabase(url);

  // A throwaway password for this run's accounts; tests read it from the environment.
  process.env.E2E_PASSWORD = `e2e-${randomBytes(12).toString("base64url")}`;
  execFileSync("npx", ["tsx", "tests/e2e/seed-e2e.ts"], {
    env: process.env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}
