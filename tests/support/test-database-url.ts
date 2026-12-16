/**
 * Returns DATABASE_URL_TEST after checking it can't point at the main database.
 * Integration tests wipe this database, so the guard is deliberately strict.
 */
export function testDatabaseUrl(): string | undefined {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) return undefined;
  const testName = databaseName(testUrl);
  if (!testName.endsWith("_test")) {
    throw new Error(
      "DATABASE_URL_TEST must name a database ending in _test (for example uniserve_test).",
    );
  }
  const mainUrl = process.env.DATABASE_URL;
  if (mainUrl && sameDatabase(mainUrl, testUrl)) {
    throw new Error("DATABASE_URL_TEST must not point at the same database as DATABASE_URL.");
  }
  return testUrl;
}

function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function sameDatabase(a: string, b: string): boolean {
  const ua = new URL(a);
  const ub = new URL(b);
  return (
    ua.hostname === ub.hostname &&
    (ua.port || "5432") === (ub.port || "5432") &&
    databaseName(a) === databaseName(b)
  );
}
