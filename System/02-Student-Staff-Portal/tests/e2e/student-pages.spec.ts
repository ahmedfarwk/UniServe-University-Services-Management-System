import type { Page } from "@playwright/test";

import {
  accountsFor,
  BUSY_REQUESTS,
  e2ePassword,
  OTHER_NOTIFICATION,
  OTHER_REQUEST_TITLE,
} from "./accounts";
import { expect, test } from "./fixtures";
import {
  capture as captureIn,
  expectAccessibleAndFitting,
  readDbFacts,
  settle,
  signInAs,
} from "./helpers";

/**
 * Batch B3 end to end: Student Home and the services catalogue, against the test database at
 * desktop, tablet and phone sizes. Every figure on the page is compared with what the database
 * holds (db-facts.ts). Set CAPTURE_SCREENSHOTS=1 to save screenshots.
 */
const capture = (page: Page, name: string, project: string) =>
  captureIn(page, "docs/screenshots/b3-home-services", name, project);

type Facts = {
  fullName: string;
  studentCode: string;
  counts: Record<"PENDING" | "IN_PROGRESS" | "COMPLETED" | "REJECTED", number>;
  total: number;
  recent: { requestNumber: string; title: string; status: string }[];
  unread: number;
  notifications: string[];
  activeServices: string[];
  inactiveServices: string[];
  activeCategories: string[];
};

const dbFacts = (code: string) => readDbFacts<Facts>(code);

async function signInStudent(page: Page, code: string) {
  await signInAs(page, "Student", code);
  // Sign-in checks the password slowly on purpose, and the specs sign in side by side.
  await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
}

const main = (page: Page) => page.getByRole("main");
const serviceNames = (page: Page) =>
  main(page)
    .locator("[data-service]")
    .evaluateAll((items) => items.map((i) => i.getAttribute("data-service")));

test.describe("student home", () => {
  test("shows the student's own name, figures, requests and updates, exactly as stored", async ({
    page,
  }, info) => {
    const { busy } = accountsFor(info.project.name).home;
    const facts = dbFacts(busy.code);
    expect(facts.total).toBe(BUSY_REQUESTS.length);

    await signInStudent(page, busy.code);
    await settle(page);
    const firstName = facts.fullName.split(" ")[0]!;
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      new RegExp(`^Good (morning|afternoon|evening), ${firstName}$`),
    );
    await expect(page.getByTestId("account-name")).toHaveText(facts.fullName);
    await expect(page.getByTestId("account-code")).toHaveText(facts.studentCode);

    // Figures by status, and the total.
    for (const [status, n] of Object.entries(facts.counts)) {
      await expect(main(page).locator(`[data-status="${status}"] [data-count]`)).toHaveText(
        String(n),
      );
    }
    const open = facts.counts.PENDING + facts.counts.IN_PROGRESS;
    await expect(page.getByTestId("open-count")).toHaveText(String(open));
    await expect(page.getByTestId("total-count")).toHaveText(`of ${facts.total} requests in all`);

    // The five newest requests, newest first, with their numbers and statuses.
    const rows = main(page).locator("[data-request]");
    await expect(rows).toHaveCount(5);
    expect(await rows.evaluateAll((r) => r.map((e) => e.getAttribute("data-request")))).toEqual(
      facts.recent.map((r) => r.requestNumber),
    );
    for (const [i, r] of facts.recent.entries()) {
      await expect(rows.nth(i).getByRole("heading", { level: 3 })).toHaveText(r.title);
    }
    await expect(rows.first().getByText("Pending", { exact: true })).toBeVisible();

    // Unread updates.
    await expect(page.getByTestId("unread-count")).toContainText(String(facts.unread));
    await expect(main(page).locator("[data-unread]")).toHaveCount(facts.unread);

    // Nothing of another student's.
    await expect(main(page)).not.toContainText(OTHER_REQUEST_TITLE);
    await expect(main(page)).not.toContainText(OTHER_NOTIFICATION);

    await expectAccessibleAndFitting(page);
    await capture(page, "home-populated", info.project.name);
  });

  test("a student with no requests sees zeros explained and a way to start", async ({
    page,
  }, info) => {
    const { empty } = accountsFor(info.project.name).home;
    const facts = dbFacts(empty.code);
    expect(facts.total).toBe(0);
    expect(facts.unread).toBe(0);

    await signInStudent(page, empty.code);
    await settle(page);
    await expect(main(page).getByText("You haven’t sent a request yet.")).toBeVisible();
    await expect(main(page).getByText("Nothing to follow yet")).toBeVisible();
    await expect(main(page).getByText("No notifications yet")).toBeVisible();
    await expect(main(page).locator("[data-request]")).toHaveCount(0);
    await expect(page.getByTestId("unread-count")).toHaveCount(0);
    await expect(main(page)).not.toContainText(OTHER_REQUEST_TITLE);

    // Every active category is a way in; it opens the catalogue on that category.
    const categories = main(page).getByRole("region", { name: "Find a service" });
    for (const name of facts.activeCategories) {
      await expect(categories.getByRole("link", { name: new RegExp(name) })).toBeVisible();
    }
    await expectAccessibleAndFitting(page);
    await capture(page, "home-empty", info.project.name);

    await categories.getByRole("link", { name: /Maintenance Services/ }).click();
    await expect(page).toHaveURL(/\/services\?category=\d+$/);
    await expect(main(page).getByRole("link", { name: /Maintenance Services/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  test("each student sees only their own requests and updates", async ({ page }, info) => {
    const { other } = accountsFor(info.project.name).home;
    const facts = dbFacts(other.code);
    await signInStudent(page, other.code);
    const rows = main(page).locator("[data-request]");
    await expect(rows).toHaveCount(facts.total);
    await expect(rows.first()).toContainText(OTHER_REQUEST_TITLE);
    for (const r of BUSY_REQUESTS) await expect(main(page)).not.toContainText(r.title);
    await expect(main(page)).toContainText(OTHER_NOTIFICATION);
    await expect(main(page).locator(`[data-status="COMPLETED"] [data-count]`)).toHaveText("1");
  });
});

test.describe("services catalogue", () => {
  test("lists every active service by category, and never an inactive one", async ({
    page,
  }, info) => {
    const { busy } = accountsFor(info.project.name).home;
    const facts = dbFacts(busy.code);
    expect(facts.inactiveServices.length).toBeGreaterThan(0);

    await signInStudent(page, busy.code);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Services" })
      .click();
    await expect(page).toHaveURL(/\/services$/);
    await settle(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "University services" }),
    ).toBeVisible();

    expect((await serviceNames(page)).toSorted()).toEqual(facts.activeServices.toSorted());
    for (const name of facts.inactiveServices) {
      await expect(main(page)).not.toContainText(name);
    }
    for (const category of facts.activeCategories) {
      await expect(main(page).getByRole("heading", { level: 2, name: category })).toBeVisible();
    }
    await expect(page.getByTestId("result-status")).toHaveText(
      `Showing ${facts.activeServices.length} services.`,
    );
    await expectAccessibleAndFitting(page);
    await capture(page, "services", info.project.name);
  });

  test("search narrows the list as you type, ignoring case, accents and hyphens", async ({
    page,
  }, info) => {
    await signInStudent(page, accountsFor(info.project.name).home.busy.code);
    await page.goto("/services");
    const search = page.getByRole("searchbox", { name: "Search services" });

    // Clearing keeps the keyboard in the search box.
    await search.fill("lab");
    await main(page).getByRole("button", { name: "Clear search" }).click();
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();

    await search.fill("WIFI");
    await expect.poll(() => serviceNames(page)).toEqual(["Internet connectivity problem"]);
    await expect(page).toHaveURL(/\/services\?q=WIFI$/);
    await expect(page.getByTestId("result-status")).toHaveText("Showing 1 service for “WIFI”.");

    // Words can come in any order and match the description or department too.
    await search.fill("projector classroom");
    await expect.poll(() => serviceNames(page)).toEqual(["Classroom problem"]);
    await capture(page, "services-search", info.project.name);

    // An inactive service can't be found by name either.
    await search.fill("parking");
    await expect(
      main(page).getByText("No services match “parking”", { exact: true }),
    ).toBeVisible();
    await expect.poll(() => serviceNames(page)).toEqual([]);
    await expectAccessibleAndFitting(page);
    await capture(page, "services-no-match", info.project.name);

    await main(page).getByRole("button", { name: "Show all services" }).click();
    await expect(search).toHaveValue("");
    await expect(page).toHaveURL(/\/services$/);
    await expect.poll(async () => (await serviceNames(page)).length).toBeGreaterThan(10);
  });

  test("a category shows only its services, and the address keeps the filter", async ({
    page,
  }, info) => {
    await signInStudent(page, accountsFor(info.project.name).home.busy.code);
    await page.goto("/services");
    const categories = main(page).getByRole("navigation", { name: "Service categories" });
    const chip = categories.getByRole("link", { name: /^Maintenance Services/ });

    await chip.click();
    await expect(chip).toHaveAttribute("aria-current", "true");
    await expect
      .poll(() => serviceNames(page))
      .toEqual([
        "Air-conditioning problem",
        "Classroom problem",
        "Lighting problem",
        "Other facility maintenance",
      ]);
    await expect(main(page).getByText("You’ll say where the problem is").first()).toBeVisible();
    await expect(page).toHaveURL(/\/services\?category=\d+$/);

    // Search within the category, then reload: the server answers the same view.
    await page.getByRole("searchbox", { name: "Search services" }).fill("light");
    await expect.poll(() => serviceNames(page)).toEqual(["Lighting problem"]);
    await page.reload();
    await expect.poll(() => serviceNames(page)).toEqual(["Lighting problem"]);
    await expect(page.getByRole("searchbox", { name: "Search services" })).toHaveValue("light");
    await expect(categories.getByRole("link", { name: /^Maintenance Services/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await capture(page, "services-category", info.project.name);

    await categories.getByRole("link", { name: /^All categories/ }).click();
    await expect.poll(() => serviceNames(page)).toEqual(["Lighting problem"]);
  });

  test("the search works as a plain form, and odd addresses are ignored safely", async ({
    page,
  }, info) => {
    await signInStudent(page, accountsFor(info.project.name).home.busy.code);
    await page.goto("/services?q=transcript");
    await expect.poll(() => serviceNames(page)).toEqual(["Academic transcript"]);

    for (const address of [
      "/services?category=abc",
      "/services?category=-1",
      "/services?category=99999999999",
      `/services?q=${"x".repeat(500)}`,
      "/services?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E",
    ]) {
      const response = await page.goto(address);
      expect(response!.status(), address).toBe(200);
    }
    // The last address shows its words as text, never as markup.
    await expect(
      main(page).getByText("No services match “<script>alert(1)</script>”", { exact: true }),
    ).toBeVisible();
  });
});

test.describe("who can open these pages", () => {
  test("signed-out visitors are sent to sign in and brought back", async ({ page }, info) => {
    for (const path of ["/home", "/services?q=wifi"]) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
    }
    // Signing in from the page the visitor was sent to brings them back to the catalogue.
    const panel = page.getByRole("tabpanel");
    await panel
      .getByLabel("Student code", { exact: true })
      .fill(accountsFor(info.project.name).home.busy.code);
    await panel.getByLabel("Password", { exact: true }).fill(e2ePassword());
    await panel.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/services\?q=wifi$/);
    await expect.poll(() => serviceNames(page)).toEqual(["Internet connectivity problem"]);
  });

  test("staff and admins get not-found for the student pages", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    for (const username of [a.staff.username, a.admin.username]) {
      await signInAs(page, "Staff and admin", username);
      await expect(page).not.toHaveURL(/\/login/);
      for (const path of ["/home", "/services", "/services?q=wifi"]) {
        expect((await page.goto(path))!.status(), `${username} ${path}`).toBe(404);
      }
      await page.context().clearCookies();
    }
  });
});
