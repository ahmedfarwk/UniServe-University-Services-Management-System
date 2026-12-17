import type { Page } from "@playwright/test";

import { accountsFor, LISTER_REQUESTS, OTHER_REQUEST_TITLE } from "./accounts";
import { expect, test } from "./fixtures";
import {
  capture as captureIn,
  expectAccessibleAndFitting,
  formAlert,
  readDbFacts,
  settle,
  signInAs,
} from "./helpers";

/**
 * Batch B4 end to end: sending a request and My Requests, against the test database at desktop,
 * tablet and phone sizes. Every request the browser sends is checked in the database itself.
 * Set CAPTURE_SCREENSHOTS=1 to save screenshots.
 */
const capture = (page: Page, name: string, project: string) =>
  captureIn(page, "docs/screenshots/b4-requests", name, project);

type StoredRequest = {
  requestNumber: string;
  title: string;
  description: string;
  status: string;
  location: string | null;
  assigned: boolean;
  service: string;
  department: string;
  history: {
    kind: string;
    oldStatus: string | null;
    newStatus: string | null;
    byStudent: boolean;
  }[];
  notifications: number;
};
type Facts = {
  counts: Record<"PENDING" | "IN_PROGRESS" | "COMPLETED" | "REJECTED", number>;
  total: number;
  requests: StoredRequest[];
  serviceIds: Record<string, number>;
  inactiveServices: string[];
};
const dbFacts = (code: string) => readDbFacts<Facts>(code);

const main = (page: Page) => page.getByRole("main");
const rowNumbers = (page: Page) =>
  main(page)
    .locator("[data-request]")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-request")));

async function signInStudent(page: Page, code: string) {
  await signInAs(page, "Student", code);
  // Sign-in checks the password slowly on purpose, and the specs sign in side by side.
  await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
}

/** Opens a service's request form from the catalogue, as a student would. */
async function openForm(page: Page, service: string) {
  await page.goto("/services");
  // Each service is a heading whose link, named just for the service, covers the card.
  const heading = main(page).getByRole("heading", { level: 3, name: service, exact: true });
  await heading.getByRole("link", { name: service, exact: true }).click();
  await expect(page).toHaveURL(/\/services\/\d+\/new$/);
  await expect(page.getByTestId("service-name")).toHaveText(service);
  await expect(page).toHaveTitle(new RegExp(`^New request: ${service}`));
}

test.describe("sending a request", () => {
  test("a maintenance request needs a location, is checked, and reaches its department", async ({
    page,
  }, info) => {
    const { sender } = accountsFor(info.project.name).requests;
    await signInStudent(page, sender.code);
    await openForm(page, "Lighting problem");
    await expect(page.getByTestId("service-department")).toHaveText("Facilities Maintenance");
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "new-request", info.project.name);

    // Nothing filled in: every field is explained, and the browser sends nothing.
    await main(page).getByRole("button", { name: "Send request" }).click();
    await expect(formAlert(page)).toContainText("Check the 3 fields marked below.");
    await expect(page.getByLabel("Title", { exact: true })).toBeFocused();
    await expect(main(page)).toContainText("Enter a title for your request.");
    await expect(main(page)).toContainText("Describe what you need.");
    await expect(main(page)).toContainText("Say where the problem is");
    await expectAccessibleAndFitting(page);
    await capture(page, "new-request-errors", info.project.name);
    expect(dbFacts(sender.code).requests.filter((r) => r.service === "Lighting problem")).toEqual(
      [],
    );

    const title = `Corridor lights out ${info.project.name}`;
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page
      .getByLabel("Description", { exact: true })
      .fill("Half the lights on floor 3 are out since Monday.");
    await page.getByLabel("Location", { exact: true }).fill("Science Building, floor 3");
    // A double click sends one request.
    await main(page).getByRole("button", { name: "Send request" }).dblclick();

    // The confirmation takes focus, so a screen reader reads the number out.
    const confirmation = main(page).getByRole("group", { name: "Request sent" });
    await expect(confirmation).toBeFocused();
    const number = (await confirmation.textContent())!.match(/REQ-\d{4}-\d{6}/)![0];
    // The one-time flag leaves the address, so a reload doesn't confirm it again.
    await expect(page).toHaveURL(/\/requests$/);
    await expect(confirmation).toContainText(
      `Your request number is ${number}. It went to Facilities Maintenance`,
    );
    const row = main(page).locator(`[data-request="${number}"]`);
    await expect(row).toHaveAttribute("data-new", "true");
    await expect(row).toContainText(title);
    await expect(row).toContainText("Pending");

    // The database holds exactly this, once.
    const stored = dbFacts(sender.code).requests.filter((r) => r.title === title);
    expect(stored).toEqual([
      {
        requestNumber: number,
        title,
        description: "Half the lights on floor 3 are out since Monday.",
        status: "PENDING",
        location: "Science Building, floor 3",
        assigned: false,
        service: "Lighting problem",
        department: "Facilities Maintenance",
        history: [{ kind: "CREATED", oldStatus: null, newStatus: "PENDING", byStudent: true }],
        notifications: 0,
        notifiedOthers: 0,
        comments: [],
        rejectionReason: null,
        assignee: null,
      },
    ]);
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "request-sent", info.project.name);
  });

  test("sending the same request again doesn't make a copy", async ({ page }, info) => {
    const { sender } = accountsFor(info.project.name).requests;
    await signInStudent(page, sender.code);
    await openForm(page, "Academic transcript");
    await expect(page.getByLabel("Location", { exact: true })).toHaveCount(0);

    const title = `Sealed transcript ${info.project.name}`;
    const send = async () => {
      await page.getByLabel("Title", { exact: true }).fill(title);
      await page
        .getByLabel("Description", { exact: true })
        .fill("Two sealed copies for a master's application.");
      await main(page).getByRole("button", { name: "Send request" }).click();
      await expect(page).toHaveURL(/\/requests$/);
    };
    await send();
    const sent = main(page).getByRole("group", { name: "Request sent" });
    const number = (await sent.textContent())!.match(/REQ-\d{4}-\d{6}/)![0];
    await page.goBack();
    await expect(page).toHaveURL(/\/new$/);
    await send();
    const again = main(page).getByRole("group", { name: "You already sent this request" });
    await expect(again).toContainText(number);
    expect(dbFacts(sender.code).requests.filter((r) => r.title === title)).toHaveLength(1);
  });

  test("invisible characters don’t count as text, and nothing typed is lost", async ({
    page,
  }, info) => {
    const { sender } = accountsFor(info.project.name).requests;
    await signInStudent(page, sender.code);
    await openForm(page, "Technical assistance");
    // Invisible characters only: the browser trims them away and asks again.
    await page.getByLabel("Title", { exact: true }).fill("Help with VPN");
    await page.getByLabel("Description", { exact: true }).fill("Short​​");
    await main(page).getByRole("button", { name: "Send request" }).click();
    await expect(main(page)).toContainText("Add a little more detail: at least 10 characters.");
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Help with VPN");
    await expect(page.getByLabel("Description", { exact: true })).toBeFocused();
    expect(dbFacts(sender.code).requests.filter((r) => r.title === "Help with VPN")).toEqual([]);

    // A description pasted past the limit is kept whole and explained, never cut short.
    const long = "The VPN client stops at the sign-in step. ".repeat(50);
    await page.getByLabel("Description", { exact: true }).fill(long);
    await main(page).getByRole("button", { name: "Send request" }).click();
    await expect(main(page)).toContainText("Keep the description to 2,000 characters or fewer.");
    await expect(page.getByLabel("Description", { exact: true })).toHaveValue(long);
  });

  test("the request always belongs to the signed-in student, whatever the form says", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name);
    await signInStudent(page, a.requests.sender.code);
    await openForm(page, "Technical assistance");
    const title = `Injected owner ${info.project.name}`;
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Description", { exact: true }).fill("Please help me set up the VPN.");
    // Extra fields a tampered form might send: the server reads none of them.
    await main(page)
      .locator("form")
      .evaluate((form) => {
        for (const [name, value] of [
          ["studentId", "someone-else"],
          ["status", "COMPLETED"],
          ["requestNumber", "REQ-2026-999999"],
        ]) {
          const field = document.createElement("input");
          field.type = "hidden";
          field.name = name!;
          field.value = value!;
          form.append(field);
        }
      });
    await main(page).getByRole("button", { name: "Send request" }).click();
    await expect(main(page).getByRole("group", { name: "Request sent" })).toBeVisible();
    const [stored] = dbFacts(a.requests.sender.code).requests.filter((r) => r.title === title);
    expect(stored).toMatchObject({ status: "PENDING", service: "Technical assistance" });
    expect(stored!.requestNumber).not.toBe("REQ-2026-999999");
    expect(dbFacts(a.requests.none.code).total).toBe(0);
  });

  test("inactive, unknown and malformed services have no form", async ({ page }, info) => {
    const { sender } = accountsFor(info.project.name).requests;
    const facts = dbFacts(sender.code);
    const inactiveId = facts.serviceIds[facts.inactiveServices[0]!];
    await signInStudent(page, sender.code);
    for (const path of [
      `/services/${inactiveId}/new`,
      "/services/999999/new",
      "/services/abc/new",
      "/services/0/new",
    ]) {
      expect((await page.goto(path))!.status(), path).toBe(404);
    }
  });
});

test.describe("my requests", () => {
  test("lists the student's own requests by page, exactly as stored", async ({ page }, info) => {
    const { lister } = accountsFor(info.project.name).requests;
    const facts = dbFacts(lister.code);
    expect(facts.total).toBe(LISTER_REQUESTS.length);

    await signInStudent(page, lister.code);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "My requests" })
      .click();
    await expect(page).toHaveURL(/\/requests$/);
    await settle(page);
    await expect(page.getByRole("heading", { level: 1, name: "My requests" })).toBeVisible();
    await expect
      .poll(() => rowNumbers(page))
      .toEqual(facts.requests.slice(0, 20).map((r) => r.requestNumber));
    await expect(page.getByTestId("result-count")).toHaveText(
      `Showing 1–20 of ${facts.total} requests.`,
    );
    const first = main(page).locator("[data-request]").first();
    await expect(first).toContainText(facts.requests[0]!.title);
    await expect(first).toContainText(facts.requests[0]!.service);
    await expect(main(page)).not.toContainText(OTHER_REQUEST_TITLE);
    await expectAccessibleAndFitting(page);
    await capture(page, "my-requests", info.project.name);

    await main(page).getByRole("link", { name: "Next page" }).click();
    await expect(page).toHaveURL(/\/requests\?page=2$/);
    await expect
      .poll(() => rowNumbers(page))
      .toEqual(facts.requests.slice(20).map((r) => r.requestNumber));
    await expect(main(page).getByText("Page 2 of 2")).toBeVisible();
  });

  test("filters by status, searches and sorts, with counts from the database", async ({
    page,
  }, info) => {
    const { lister } = accountsFor(info.project.name).requests;
    const facts = dbFacts(lister.code);
    await signInStudent(page, lister.code);
    await page.goto("/requests");
    const statuses = main(page).getByRole("navigation", { name: "Filter by status" });

    await statuses.getByRole("link", { name: /^Pending/ }).click();
    await expect(page).toHaveURL(/\/requests\?status=PENDING$/);
    await expect(statuses.getByRole("link", { name: /^Pending/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect
      .poll(() => rowNumbers(page))
      .toEqual(facts.requests.filter((r) => r.status === "PENDING").map((r) => r.requestNumber));
    await expect(statuses.getByRole("link", { name: /^Pending/ })).toContainText(
      String(facts.counts.PENDING),
    );
    await capture(page, "my-requests-pending", info.project.name);

    // Search by request number, within all statuses.
    const target = facts.requests[5]!;
    await page.goto("/requests");
    await page
      .getByRole("searchbox", { name: "Search by request number, title or service" })
      .fill(target.requestNumber);
    await page
      .getByRole("searchbox", { name: "Search by request number, title or service" })
      .press("Enter");
    await expect(page).toHaveURL(new RegExp(`q=${target.requestNumber}`));
    await expect.poll(() => rowNumbers(page)).toEqual([target.requestNumber]);

    // Sort oldest first.
    await page.goto("/requests");
    // Choosing a sort changes nothing until Show requests, so arrow keys never reload the page.
    await page.getByLabel("Sort").selectOption("oldest");
    await expect(page).toHaveURL(/\/requests$/);
    await main(page).getByRole("button", { name: "Show requests" }).click();
    await expect(page).toHaveURL(/sort=oldest/);
    await expect
      .poll(() => rowNumbers(page))
      .toEqual(
        facts.requests
          .toReversed()
          .slice(0, 20)
          .map((r) => r.requestNumber),
      );

    // Nothing matches.
    await page.goto("/requests?q=no-such-request-anywhere");
    await expect(main(page).getByText("No requests match", { exact: true })).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "my-requests-no-match", info.project.name);
    await main(page).getByRole("link", { name: "Show all requests" }).click();
    await expect(page).toHaveURL(/\/requests$/);

    // Another student's request can't be found, even by its exact title.
    await page.goto(`/requests?q=${encodeURIComponent(OTHER_REQUEST_TITLE)}`);
    await expect(main(page).getByText("No requests match", { exact: true })).toBeVisible();
  });

  test("a student with no requests is shown how to start", async ({ page }, info) => {
    const { none } = accountsFor(info.project.name).requests;
    await signInStudent(page, none.code);
    await page.goto("/requests");
    await expect(main(page).getByText("You haven’t sent a request yet")).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "my-requests-empty", info.project.name);
    await main(page).getByRole("link", { name: "Browse services" }).click();
    await expect(page).toHaveURL(/\/services$/);
  });

  test("a confirmation names only the student's own request", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    const theirs = readDbFacts<Facts>(a.home.other.code).requests[0]!.requestNumber;
    await signInStudent(page, a.requests.none.code);
    await page.goto(`/requests?sent=${theirs}`);
    await expect(main(page)).not.toContainText("Request sent");
    await expect(main(page)).not.toContainText(theirs);
  });
});

test.describe("who can use these pages", () => {
  test("staff and admins get not-found; signed-out visitors sign in and come back", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name);
    const transcript = dbFacts(a.requests.none.code).serviceIds["Academic transcript"];
    for (const username of [a.staff.username, a.admin.username]) {
      await signInAs(page, "Staff and admin", username);
      await expect(page).not.toHaveURL(/\/login/);
      for (const path of ["/requests", `/services/${transcript}/new`]) {
        expect((await page.goto(path))!.status(), `${username} ${path}`).toBe(404);
      }
      await page.context().clearCookies();
    }
    await page.goto("/requests?status=PENDING");
    await expect(page).toHaveURL(/\/login\?next=%2Frequests%3Fstatus%3DPENDING$/);
    await page.goto(`/services/${transcript}/new`);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=%2Fservices%2F${transcript}%2Fnew$`));
  });
});
