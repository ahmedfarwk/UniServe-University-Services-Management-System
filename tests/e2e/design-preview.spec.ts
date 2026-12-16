import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "./fixtures";

/**
 * The design previews (sample data only) at every viewport: no accessibility
 * violations of any impact, no sideways scrolling, nothing fetched from outside.
 * Set CAPTURE_SCREENSHOTS=1 to save full-page screenshots into docs/.
 */
const SCREENS = [
  { name: "design-system", path: "/preview" },
  { name: "sign-in", path: "/preview/screens/sign-in" },
  { name: "student-home", path: "/preview/screens/student-home" },
  { name: "request", path: "/preview/screens/request" },
  { name: "staff-queue", path: "/preview/screens/staff-queue" },
  { name: "staff-queue-empty", path: "/preview/screens/staff-queue?empty=1" },
  { name: "admin", path: "/preview/screens/admin" },
];

for (const screen of SCREENS) {
  test(`${screen.name} preview is accessible and fits the viewport`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(screen.path);
    // Not "networkidle": links point at pages built in later batches, and the
    // browser's prefetches of those missing routes never settle.
    await page.waitForLoadState("load");
    await page.evaluate(() => document.fonts.ready);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.impact}: ${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`,
      ),
    ).toEqual([]);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);

    if (process.env.CAPTURE_SCREENSHOTS === "1") {
      const base = `docs/screenshots/design-system/${screen.name}-${testInfo.project.name}`;
      // The first screen, exactly as the user sees it (fixed bars included).
      await page.screenshot({ path: `${base}-screen.png` });
      // The whole page. A full-page capture would paint a fixed bar mid-page,
      // so for this capture only, fixed bottom bars sit at the end of the page.
      await page.addStyleTag({
        content: "body{position:relative} nav.fixed.bottom-0{position:absolute}",
      });
      await page.screenshot({ path: `${base}.png`, fullPage: true });
    }
  });
}

test("sign-in shows inline errors and focuses the first one", async ({ page }) => {
  await page.goto("/preview/screens/sign-in");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter your student code.")).toBeVisible();
  await expect(page.getByLabel("Student code")).toBeFocused();
  await expect(page.getByLabel("Student code")).toHaveAttribute("aria-invalid", "true");
});

test("the trend chart reads out each week from the keyboard", async ({ page }) => {
  await page.goto("/preview/screens/admin");
  const chart = page.getByRole("group", { name: /per week/ });
  await chart.focus();
  await page.keyboard.press("Home");
  await expect(page.getByText("Week of 19 Oct: 14 submitted, 11 completed.")).toBeAttached();
});
