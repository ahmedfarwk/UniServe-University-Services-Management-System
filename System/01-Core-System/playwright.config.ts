import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

import { testDatabaseUrl } from "./tests/support/test-database-url";

config({ quiet: true });
// The app under test runs on the dedicated test database, never the main one.
const testDatabase = testDatabaseUrl();
if (!testDatabase) {
  throw new Error("End-to-end tests need DATABASE_URL_TEST (a database ending in _test).");
}

const PORT = 3100;

// The server under test trusts one proxy hop, and each project sends its own address, so the
// three projects count as separate clients for sign-in and registration limits.
const clientAddress = (n: number) => ({ "x-forwarded-for": `198.51.100.${n}` });
const baseURL = `http://localhost:${PORT}`;

/** The three sizes every page is tested at (design §8.2). */
const SIZES = [
  {
    name: "desktop",
    client: 1,
    use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
  },
  {
    name: "tablet",
    client: 2,
    use: {
      ...devices["Desktop Chrome"],
      viewport: { width: 768, height: 1024 },
      hasTouch: true,
    },
  },
  {
    name: "mobile",
    client: 3,
    use: {
      ...devices["Desktop Chrome"],
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    },
  },
];
const SIZE_NAMES = SIZES.map((size) => size.name);

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    ...SIZES.map(({ name, use, client }) => ({
      name,
      grepInvert: /@quiet/,
      // Service management changes the student catalogue that B1 to B8 compare exactly.
      testIgnore: /services\.spec\.ts/,
      use: { ...use, extraHTTPHeaders: clientAddress(client) },
    })),
    // Batch B9: Services, at each size, once the projects above have finished: creating,
    // deactivating and activating services changes every student's catalogue.
    ...SIZES.map(({ name, use, client }) => ({
      name: `services-${name}`,
      testMatch: /services\.spec\.ts/,
      dependencies: SIZE_NAMES,
      use: { ...use, extraHTTPHeaders: clientAddress(client + 4) },
    })),
    {
      // Checks that need the data to stand still (the Overview's system-wide figures), run
      // once every project above has finished changing it. Because of these dependencies, a
      // filtered run (one spec file) still runs those projects in full: add --no-deps, or name
      // a project (--project=desktop), to run one spec on its own.
      name: "quiet",
      grep: /@quiet/,
      dependencies: [...SIZE_NAMES, ...SIZE_NAMES.map((name) => `services-${name}`)],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        extraHTTPHeaders: clientAddress(4),
      },
    },
  ],
  webServer: {
    // Always test a fresh production build, never a dev server that happens to be running.
    command: `npm run build && npx next start --port ${PORT}`,
    url: baseURL,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      UNISERVE_DESIGN_PREVIEW: "1",
      DATABASE_URL: testDatabase,
      TRUSTED_PROXY_HOPS: "1",
    },
  },
});
