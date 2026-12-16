import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

type Fixtures = {
  /** URLs of every request the page made to a non-local host. */
  externalRequests: string[];
};

/**
 * Every test using this `test` fails if the page contacts any host other than
 * the local app: UniServe must work fully offline (SNFR-08).
 */
export const test = base.extend<Fixtures>({
  externalRequests: [
    async ({ page }, use) => {
      const external: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        const isLocal =
          url.protocol === "data:" || url.protocol === "blob:" || LOCAL_HOSTS.has(url.hostname);
        if (!isLocal) external.push(request.url());
      });
      await use(external);
      expect(external, "the page made requests to external hosts").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Fails on any axe violation with "serious" or "critical" impact (WCAG 2.2 AA rules). */
export async function expectNoA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    serious.map(
      (violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} nodes)`,
    ),
  ).toEqual([]);
}
