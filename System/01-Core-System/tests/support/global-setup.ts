import { config } from "dotenv";

import { rebuildTestDatabase } from "./rebuild-test-db";
import { testDatabaseUrl } from "./test-database-url";

/**
 * Rebuilds the test database from the migrations once per test run.
 * Only DATABASE_URL_TEST is touched (guarded in testDatabaseUrl).
 */
export default async function setup() {
  config({ quiet: true });
  const url = testDatabaseUrl();
  if (!url) return; // integration tests skip themselves without a test database
  await rebuildTestDatabase(url);
}
