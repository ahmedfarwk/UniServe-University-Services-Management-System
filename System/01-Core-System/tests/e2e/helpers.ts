import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { e2ePassword } from "./accounts";
import { expect } from "./fixtures";

/** Shared steps for the end-to-end specs. */

/** A form's error message, whether announced as an alert or by taking focus. */
export const formAlert = (page: Page) => page.getByRole("main").locator("[data-form-alert]");

export async function settle(page: Page) {
  await page.waitForLoadState("load");
  // After a server action redirects, the URL changes before the new page's <title> streams in.
  await page.waitForFunction(() => document.title.trim() !== "");
  await page.evaluate(() => document.fonts.ready);
}

export async function expectAccessibleAndFitting(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(
    results.violations.map(
      (v) =>
        `${v.impact}: ${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`,
    ),
  ).toEqual([]);
  // Against the emulated screen, not innerWidth: a phone browser widens its layout viewport
  // to fit a page that overflows, which would hide the overflow from innerWidth.
  const screenWidth = page.viewportSize()!.width;
  const overflow = (await page.evaluate(() => document.documentElement.scrollWidth)) - screenWidth;
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);
}

/** Saves a full-page screenshot when CAPTURE_SCREENSHOTS=1. */
export async function capture(page: Page, dir: string, name: string, project: string) {
  if (process.env.CAPTURE_SCREENSHOTS !== "1") return;
  // A full-page picture draws fixed and sticky bars where the window happens to be. Show the
  // page from its top, with the phone tab bar at the end of the page, as a reader meets them.
  // Focus stays where it is.
  await page.evaluate(() => window.scrollTo(0, 0));
  const style = await page.addStyleTag({
    content: "body{position:relative}[data-tab-bar]{position:absolute!important}",
  });
  const picture = await page.screenshot({ fullPage: true });
  await style.evaluate((el) => (el as Element).remove());
  await writeScreenshot(`${dir}/${name}-${project}.png`, picture);
}

/**
 * Writes a screenshot, retrying briefly: on Windows a scanner or indexer can hold a picture
 * written a moment ago, and the open then fails with UNKNOWN, EBUSY or EPERM.
 */
async function writeScreenshot(path: string, picture: Buffer) {
  await mkdir(dirname(path), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    try {
      await writeFile(path, picture);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 5 || !["UNKNOWN", "EBUSY", "EPERM"].includes(code ?? "")) throw error;
      await wait(200 * attempt);
    }
  }
}

export async function signInAs(
  page: Page,
  tab: "Student" | "Staff and admin",
  id: string,
  password = e2ePassword(),
) {
  await page.goto(tab === "Student" ? "/login" : "/login?as=staff");
  const panel = page.getByRole("tabpanel");
  await panel.getByLabel(tab === "Student" ? "Student code" : "Username", { exact: true }).fill(id);
  await panel.getByLabel("Password", { exact: true }).fill(password);
  await panel.getByRole("button", { name: "Sign in" }).click();
}

/**
 * What the test database holds for one student and for the catalogue (db-facts.ts), so a spec
 * can compare a page with the database itself. Runs tsx under this Node, with no shell.
 */
export function readDbFacts<T>(studentCode: string): T {
  return runFacts<T>("tests/e2e/db-facts.ts", studentCode);
}

/** The same for one staff member (staff-facts.ts): their department's requests and notifications. */
export function readStaffFacts<T>(username: string): T {
  return runFacts<T>("tests/e2e/staff-facts.ts", username);
}

/** The same for the admin specs (admin-facts.ts): system-wide figures and one Admin Desk. */
export function readAdminFacts<T>(project: string): T {
  return runFacts<T>("tests/e2e/admin-facts.ts", project);
}

/** The same for the B8 accounts of one project (users-facts.ts). */
export function readUsersFacts<T>(project: string): T {
  return runFacts<T>("tests/e2e/users-facts.ts", project);
}

/** The same for the B9 services of one project (services-facts.ts). */
export function readServicesFacts<T>(project: string): T {
  return runFacts<T>("tests/e2e/services-facts.ts", project);
}

function runFacts<T>(script: string, argument: string): T {
  const out = execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", script, argument], {
    env: process.env,
    encoding: "utf8",
  });
  return JSON.parse(out.trim().split("\n").at(-1)!) as T;
}
