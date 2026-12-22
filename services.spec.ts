import type { Browser, Page, TestInfo } from "@playwright/test";

import { accountsFor } from "./accounts";
import { expect, test } from "./fixtures";
import {
  capture as captureIn,
  expectAccessibleAndFitting,
  formAlert,
  readServicesFacts,
  settle,
  signInAs,
} from "./helpers";

/**
 * Batch B9 end to end: Services and the service page, at desktop, tablet and phone sizes. These
 * run in the services-* projects, after B1 to B8, because they change every student's
 * catalogue. Each change has a service of its own (accounts.ts, services), and each test
 * checks the result in the database itself (services-facts.ts), not only on the page.
 * CAPTURE_SCREENSHOTS=1 saves screenshots.
 */
type ServiceFacts = {
  id: number;
  description: string;
  isActive: boolean;
  requiresLocation: boolean;
  category: string;
  department: string;
  requests: { requestNumber: string; title: string; status: string }[];
};
type Facts = {
  services: Record<string, ServiceFacts>;
  audit: { action: string; service: string | null; detail: string | null }[];
};

/** The size this project tests at: "services-tablet" is the tablet. */
const sizeOf = (info: TestInfo) => info.project.name.replace(/^services-/, "");
const facts = (info: TestInfo) => readServicesFacts<Facts>(sizeOf(info));
const capture = (page: Page, name: string, info: TestInfo) =>
  captureIn(page, "docs/screenshots/b9-services", name, sizeOf(info));

const main = (page: Page) => page.getByRole("main");
const rows = (page: Page) => main(page).locator("tbody tr[data-service]");
const dialog = (page: Page) => page.getByRole("alertdialog");

/** Signs in from an address of this worker's own, so parallel sign-ins never meet the throttle. */
async function signInFrom(page: Page, tab: "Student" | "Staff and admin", id: string, slot = 0) {
  const info = test.info();
  const base = { desktop: 160, tablet: 190, mobile: 220 }[sizeOf(info)] ?? 160;
  await page.context().setExtraHTTPHeaders({
    "x-forwarded-for": `203.0.113.${base + ((info.parallelIndex * 3 + slot) % 30) + 1}`,
  });
  await signInAs(page, tab, id);
}

async function signInAdmin(page: Page, info: TestInfo) {
  await signInFrom(page, "Staff and admin", accountsFor(sizeOf(info)).admin.username);
  await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
}

/** A second browser for someone else, signed in as them. */
async function otherBrowser(
  browser: Browser,
  info: TestInfo,
  tab: "Student" | "Staff and admin",
  id: string,
  landing: RegExp,
) {
  const context = await browser.newContext({ extraHTTPHeaders: info.project.use.extraHTTPHeaders });
  const page = await context.newPage();
  await signInFrom(page, tab, id, 1);
  await expect(page).toHaveURL(landing, { timeout: 20_000 });
  return { context, page };
}

/**
 * Waits until React has hydrated the page's forms. Filling a field before that races React
 * setting its default value, which collapses the selection fill() makes, so the typed text
 * lands in front of the old text (a race between two machine steps, not something typing
 * can hit; see design-system §18).
 */
async function hydrated(page: Page) {
  await page.waitForFunction(() => {
    const forms = [...document.querySelectorAll("main form")];
    return (
      forms.length > 0 &&
      forms.every((form) => Object.keys(form).some((key) => key.startsWith("__reactProps")))
    );
  });
}

/** Opens a service from Services, found by its name. */
async function openService(page: Page, name: string) {
  await page.goto(`/admin/services?q=${encodeURIComponent(name)}`);
  await expect(rows(page)).toHaveCount(1);
  await rows(page).getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await settle(page);
  await hydrated(page);
}

/**
 * The service names a student's catalogue shows, once it has rendered: the page header first,
 * then at least one service (every student's catalogue has the seeded ones).
 */
async function catalogueNames(page: Page) {
  await page.goto("/services");
  await expect(page.getByRole("heading", { level: 1, name: "University services" })).toBeVisible();
  const services = main(page).locator("[data-service]");
  await expect(services.first()).toBeVisible();
  return services.evaluateAll((items) => items.map((item) => item.getAttribute("data-service")));
}

test.describe("Services", () => {
  test("lists every service, deactivated ones too, with search, filters and counts", async ({
    page,
  }, info) => {
    const l = accountsFor(sizeOf(info)).services.listing;
    await signInAdmin(page, info);
    if (sizeOf(info) === "desktop") {
      // The navigation's link: once the overview has streamed in, its table has
      // "… services" links too.
      await page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Services" })
        .click();
    } else {
      await page.goto("/admin/services");
    }
    await expect(page).toHaveURL(/\/admin\/services$/);
    await expect(page.getByRole("heading", { level: 1, name: "Services" })).toBeVisible();
    // More services than a page holds: the count and the page links say so.
    await expect(main(page).getByTestId("result-count")).toHaveText(
      /^Showing 1–20 of \d+ services\.$/,
    );
    await expect(rows(page)).toHaveCount(20);
    await expect(main(page).getByRole("navigation", { name: /pages/i })).toBeVisible();
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "services-list", info);

    // One department: exactly its services, deactivated ones included, as the database has them.
    const f = facts(info);
    const listed = Object.entries(f.services).filter(([, s]) => s.department === l.desk);
    await page.getByLabel("Department").selectOption({ label: l.desk });
    await page.getByRole("button", { name: "Show services" }).click();
    await expect(page).toHaveURL(/department=\d+/);
    await expect(rows(page)).toHaveCount(listed.length);
    expect(await rows(page).evaluateAll((trs) => trs.map((tr) => tr.dataset.service))).toEqual(
      listed.map(([name]) => name).toSorted(),
    );
    for (const name of l.inactive) {
      await expect(rows(page).filter({ hasText: name })).toContainText("Deactivated");
    }
    for (const name of l.active) {
      await expect(rows(page).filter({ hasText: name })).toContainText("Active");
    }
    // The status counts follow the department filter.
    const status = page.getByLabel("Status");
    await expect(status.locator("option")).toHaveText([
      `Any status (${listed.length})`,
      `Active (${l.active.length})`,
      `Deactivated (${l.inactive.length})`,
    ]);
    await capture(page, "services-filtered", info);

    await status.selectOption("inactive");
    await page.getByRole("button", { name: "Show services" }).click();
    await expect(page).toHaveURL(/status=inactive/);
    await expect(rows(page)).toHaveCount(l.inactive.length);

    // The search reads descriptions too; a search with no match says so and offers a way back.
    await page.goto(`/admin/services?q=${encodeURIComponent(l.active[2]!)}`);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText(`${l.desk} services`);
    await page.goto("/admin/services?q=no-such-service-anywhere");
    await expect(main(page).getByText("No services match")).toBeVisible();
    await expect(main(page).getByRole("link", { name: "Clear the filters" })).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "services-no-match", info);
  });

  test("students and staff can't open Services or a service", async ({ page }, info) => {
    const a = accountsFor(sizeOf(info));
    const id = facts(info).services[a.services.loan]!.id;
    await signInFrom(page, "Staff and admin", a.services.staff.username);
    await expect(page).toHaveURL(/\/queue$/, { timeout: 20_000 });
    for (const path of ["/admin/services", "/admin/services?create=1", `/admin/services/${id}`]) {
      expect((await page.goto(path))!.status(), path).toBe(404);
    }
    await page.context().clearCookies();
    await signInFrom(page, "Student", a.services.student.code);
    await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
    expect((await page.goto("/admin/services"))!.status()).toBe(404);
    expect((await page.goto(`/admin/services/${id}`))!.status()).toBe(404);
  });
});

test.describe("creating a service", () => {
  test("explains every mistake, refuses a name already used, then creates it", async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(120_000);
    const v = accountsFor(sizeOf(info)).services;
    await signInAdmin(page, info);
    await page.goto("/admin/services");
    await main(page).getByRole("link", { name: "Create service" }).click();
    await expect(page).toHaveURL(/\/admin\/services\?create=1#create$/);
    await expect(page.getByRole("heading", { name: "Create a service" })).toBeFocused();
    await hydrated(page);

    // Nothing filled in: the browser names every problem, and focus goes to the first.
    await main(page).getByRole("button", { name: "Create service" }).click();
    await expect(formAlert(page).locator("li")).toHaveText([
      "Name: Enter the service’s name.",
      "Description: Describe the service.",
      "Category: Choose one of the categories in the list.",
    ]);
    await expect(page.getByLabel("Name")).toBeFocused();
    await expect(page.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
    await expectAccessibleAndFitting(page);
    await capture(page, "create-service-errors", info);

    // A name the category already has, in other letters: the server refuses it, and keeps
    // everything that was typed.
    const form = main(page).getByRole("form", { name: "Create a service" });
    // (Room keys: a service no test deactivates or renames.)
    await page.getByLabel("Name").fill(`  ${v.raced.toUpperCase()} `);
    await page.getByLabel("Description").fill("Borrow a camera for a project, for up to a week.");
    await form.getByLabel("Category").selectOption({ label: `${v.desk} services` });
    await page.getByLabel("Ask students for a location").check();
    await main(page).getByRole("button", { name: "Create service" }).click();
    await expect(formAlert(page).locator("li")).toHaveText([
      "Name: Another service in this category already has this name.",
    ]);
    await expect(page.getByLabel("Name")).toBeFocused();
    await expect(page.getByLabel("Description")).toHaveValue(
      "Borrow a camera for a project, for up to a week.",
    );
    await expect(page.getByLabel("Ask students for a location")).toBeChecked();
    expect(facts(info).services[v.created]).toBeUndefined();

    await page.getByLabel("Name").fill(v.created);
    await main(page).getByRole("button", { name: "Create service" }).click();
    await expect(page.getByRole("heading", { level: 1, name: v.created })).toBeVisible();
    await expect(main(page).getByText("Service created", { exact: true })).toBeVisible();
    await expect(main(page)).toContainText(`${v.desk} services · ${v.desk}`);
    await expect(main(page).getByText("Asks for a location")).toBeVisible();
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "service-created", info);

    const created = facts(info);
    expect(created.services[v.created]).toMatchObject({
      isActive: true,
      requiresLocation: true,
      category: `${v.desk} services`,
      description: "Borrow a camera for a project, for up to a week.",
    });
    expect(created.audit.filter((e) => e.service === v.created)).toEqual([
      { action: "SERVICE_CREATED", service: v.created, detail: v.created },
    ]);

    // Students can ask for it at once.
    const student = await otherBrowser(browser, info, "Student", v.student.code, /\/home$/);
    try {
      expect(await catalogueNames(student.page)).toContain(v.created);
    } finally {
      await student.context.close();
    }
  });
});

test.describe("editing a service", () => {
  test("changes its details and moves it while it has no requests", async ({ page }, info) => {
    const v = accountsFor(sizeOf(info)).services;
    await signInAdmin(page, info);

    // A service with requests keeps its category: the list is locked and says why.
    await openService(page, v.loan);
    await expect(page.getByLabel("Category")).toBeDisabled();
    await expect(
      main(page).getByText(/^Can’t be changed: its request belongs to this category’s department/),
    ).toBeVisible();

    await openService(page, v.edited);
    await expect(page.getByLabel("Category")).toBeEnabled();
    await page.getByLabel("Name").fill(v.renamed);
    await page.getByLabel("Description").fill("Book a teaching lab for a class or a workshop.");
    await page.getByLabel("Category").selectOption({ label: `${v.desk} rentals` });
    await page.getByLabel("Ask students for a location").check();
    await expectAccessibleAndFitting(page);
    await capture(page, "service-edit", info);
    await main(page).getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("heading", { level: 1, name: v.renamed })).toBeVisible();
    await expect(main(page).getByText("Changes saved")).toBeVisible();
    await expect(main(page)).toContainText(`${v.desk} rentals · ${v.desk}`);
    await expect(
      main(page).getByRole("list", { name: "Service history" }).getByRole("listitem").first(),
    ).toContainText(
      `Changed: name (was “${v.edited}”), description, category (was “${v.desk} services”), location`,
    );

    const f = facts(info);
    expect(f.services[v.edited]).toBeUndefined();
    expect(f.services[v.renamed]).toMatchObject({
      description: "Book a teaching lab for a class or a workshop.",
      category: `${v.desk} rentals`,
      requiresLocation: true,
      isActive: true,
    });
    expect(f.audit.filter((e) => e.service === v.renamed)).toEqual([
      {
        action: "SERVICE_UPDATED",
        service: v.renamed,
        detail: `name (was “${v.edited}”), description, category (was “${v.desk} services”), location`,
      },
    ]);

    // Saving again with nothing changed says so, and records nothing.
    await main(page).getByRole("button", { name: "Save changes" }).click();
    await expect(main(page).getByText("Nothing to save")).toBeVisible();
    expect(facts(info).audit.filter((e) => e.service === v.renamed)).toHaveLength(1);
  });

  test("a page left open can't overwrite a newer change", async ({ page, browser }, info) => {
    const a = accountsFor(sizeOf(info));
    const v = a.services;
    await signInAdmin(page, info);
    await openService(page, v.raced);

    // Another tab of the same admin changes it first.
    const context = await browser.newContext({
      extraHTTPHeaders: info.project.use.extraHTTPHeaders,
    });
    const first = await context.newPage();
    try {
      await context.addCookies(await page.context().cookies());
      await first.goto(`/admin/services/${facts(info).services[v.raced]!.id}`);
      await settle(first);
      await hydrated(first);
      await first.getByLabel("Description").fill("Collect and return room keys at the desk.");
      await first.getByRole("main").getByRole("button", { name: "Save changes" }).click();
      await expect(first.getByRole("main").getByText("Changes saved")).toBeVisible();
    } finally {
      await context.close();
    }

    await page.getByLabel("Description").fill("An older idea of what this service is.");
    await main(page).getByRole("button", { name: "Save changes" }).click();
    const alert = formAlert(page);
    await expect(alert).toContainText("This service has changed since the page loaded");
    await expect(alert).toBeFocused();
    await expect(main(page).getByRole("button", { name: "Save changes" })).toHaveCount(0);
    await expectAccessibleAndFitting(page);
    await capture(page, "service-stale", info);
    expect(facts(info).services[v.raced]!.description).toBe(
      "Collect and return room keys at the desk.",
    );

    await alert.getByRole("link", { name: "Reload this service" }).click();
    await expect(page.getByLabel("Description")).toHaveValue(
      "Collect and return room keys at the desk.",
    );
  });
});

test.describe("activation", () => {
  test("deactivating hides it from students; its open request is still finished", async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(150_000);
    const v = accountsFor(sizeOf(info)).services;
    const before = facts(info).services[v.loan]!;
    expect(before.requests.map((r) => r.status)).toEqual(["PENDING"]);
    await signInAdmin(page, info);
    await openService(page, v.loan);
    const availability = main(page).getByRole("region", { name: "Availability" });
    await expect(availability).toContainText("Open requests1");

    // Cancel changes nothing and returns focus to the button that asked.
    const deactivate = availability.getByRole("button", { name: "Deactivate service" });
    await deactivate.click();
    await expect(
      dialog(page).getByRole("heading", { name: `Deactivate ${v.loan}?` }),
    ).toBeFocused();
    await expect(dialog(page)).toContainText(
      "Its open request stays as it is: the student can still follow it, and staff can still work on it to the end.",
    );
    await expectAccessibleAndFitting(page);
    await capture(page, "deactivate-service-dialog", info);
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(deactivate).toBeFocused();
    expect(facts(info).services[v.loan]!.isActive).toBe(true);

    await deactivate.click();
    await dialog(page).getByRole("button", { name: "Deactivate service" }).click();
    await expect(main(page).getByText("Service deactivated")).toBeVisible();
    await expect(main(page).getByText("Its open request stays with staff")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(v.loan);
    await expect(main(page).locator("header")).toContainText("Deactivated");
    await settle(page);
    await capture(page, "service-deactivated", info);
    const after = facts(info);
    expect(after.services[v.loan]!.isActive).toBe(false);
    expect(after.audit.filter((e) => e.service === v.loan)).toEqual([
      { action: "SERVICE_DEACTIVATED", service: v.loan, detail: "1 open request" },
    ]);

    // Its request stays one click away for the admin, in All requests.
    const request = before.requests[0]!;
    await availability.getByRole("link", { name: "See its requests" }).click();
    await expect(page).toHaveURL(/\/admin\/requests\?.*service=\d+/);
    await expect(main(page)).toContainText(`Only requests for ${v.loan}.`);
    await expect(main(page).getByText(request.title, { exact: true })).toBeVisible();
    await page.goBack();

    // The student no longer sees it, can't ask for it, and still follows their request.
    const student = await otherBrowser(browser, info, "Student", v.student.code, /\/home$/);
    try {
      expect(await catalogueNames(student.page)).not.toContain(v.loan);
      expect((await student.page.goto(`/services/${before.id}/new`))!.status()).toBe(404);
      await student.page.goto(`/requests/${request.requestNumber}`);
      await expect(
        student.page.getByRole("heading", { level: 1, name: request.title }),
      ).toBeVisible();
      await expect(student.page.getByRole("main")).toContainText(v.loan);
    } finally {
      await student.context.close();
    }

    // The staff member works on it to the end.
    const staff = await otherBrowser(
      browser,
      info,
      "Staff and admin",
      v.staff.username,
      /\/queue$/,
    );
    try {
      const next = () => staff.page.getByRole("main").getByRole("region", { name: "Next step" });
      await staff.page.goto(`/requests/${request.requestNumber}`);
      await next().getByRole("button", { name: "Start work" }).click();
      await expect(
        staff.page.getByRole("main").getByText("Status changed to In progress"),
      ).toBeVisible();
      await next().getByRole("button", { name: "Mark completed" }).click();
      await next().getByRole("button", { name: "Yes, mark completed" }).click();
      await expect(
        staff.page.getByRole("main").getByText("Status changed to Completed"),
      ).toBeVisible();
    } finally {
      await staff.context.close();
    }
    expect(facts(info).services[v.loan]!.requests.map((r) => r.status)).toEqual(["COMPLETED"]);
  });

  test("activating puts it back in the student catalogue", async ({ page, browser }, info) => {
    const v = accountsFor(sizeOf(info)).services;
    await signInAdmin(page, info);
    await openService(page, v.dormant);
    await expect(main(page).locator("header")).toContainText("Deactivated");
    const availability = main(page).getByRole("region", { name: "Availability" });
    await availability.getByRole("button", { name: "Activate service" }).click();
    await expect(dialog(page)).toContainText(
      `Students see it again in Services, under ${v.desk} services, and can send requests for it.`,
    );
    await dialog(page).getByRole("button", { name: "Activate service" }).click();
    await expect(main(page).getByText("Service activated")).toBeVisible();
    await expect(availability.getByRole("button", { name: "Deactivate service" })).toBeVisible();
    await expectAccessibleAndFitting(page);
    expect(facts(info).audit.filter((e) => e.service === v.dormant)).toEqual([
      { action: "SERVICE_ACTIVATED", service: v.dormant, detail: null },
    ]);

    const student = await otherBrowser(browser, info, "Student", v.student.code, /\/home$/);
    try {
      expect(await catalogueNames(student.page)).toContain(v.dormant);
    } finally {
      await student.context.close();
    }
  });
});
