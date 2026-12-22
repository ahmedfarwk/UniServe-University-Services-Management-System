import type { Page } from "@playwright/test";

import { accountsFor, OVERSIGHT_REQUESTS } from "./accounts";
import { expect, test } from "./fixtures";
import {
  capture as captureIn,
  expectAccessibleAndFitting,
  formAlert,
  readAdminFacts,
  settle,
  signInAs,
} from "./helpers";

/**
 * Batch B7 end to end: the admin Overview, All requests and an admin's work on a request,
 * against the test database at desktop, tablet and phone sizes. The figures are system-wide
 * while other specs change requests side by side, so they are compared with the database in
 * the "@quiet" test, which runs after every other project has finished. Every change happens on the project's own Admin Desk,
 * one request per test, and is checked in the database. CAPTURE_SCREENSHOTS=1 saves screenshots.
 */
const capture = (page: Page, name: string, project: string) =>
  captureIn(page, "docs/screenshots/b7-admin", name, project);

type Status = "PENDING" | "IN_PROGRESS" | "COMPLETED" | "REJECTED";
type DeskRequest = {
  requestNumber: string;
  title: string;
  status: Status;
  assignee: { username: string; fullName: string } | null;
  student: string;
  comments: { content: string; by: string }[];
  history: {
    kind: string;
    from: Status | null;
    to: Status | null;
    assignedTo: string | null;
    by: string;
  }[];
  notifications: { message: string; to: string }[];
};
type AdminFacts = {
  figures: {
    PENDING: number;
    IN_PROGRESS: number;
    COMPLETED: number;
    REJECTED: number;
    unassigned: number;
    total: number;
    users: { total: number; students: number; staff: number; admins: number; inactive: number };
  };
  desk: {
    id: number;
    name: string;
    staff: { username: string; fullName: string; isActive: boolean }[];
    requests: DeskRequest[];
  };
  audit: { action: string; detail: string; by: string | null }[];
};
const facts = (project: string) => readAdminFacts<AdminFacts>(project);
const deskRequest = (project: string, title: string) =>
  facts(project).desk.requests.find((r) => r.title === title)!;

const main = (page: Page) => page.getByRole("main");
const rows = (page: Page) => main(page).locator("tbody tr[data-request]");
const assignPanel = (page: Page) => main(page).getByTestId("assign-panel");
const count = (n: number) => new Intl.NumberFormat("en-GB").format(n);

/** Signs in from an address of this worker's own, so parallel sign-ins never meet the throttle. */
async function signInFrom(page: Page, tab: "Student" | "Staff and admin", id: string) {
  const { parallelIndex, project } = test.info();
  const base = { desktop: 0, tablet: 40, mobile: 80 }[project.name] ?? 120;
  await page
    .context()
    .setExtraHTTPHeaders({ "x-forwarded-for": `192.0.2.${base + parallelIndex + 1}` });
  await signInAs(page, tab, id);
}

async function signInAdmin(page: Page, project: string) {
  await signInFrom(page, "Staff and admin", accountsFor(project).admin.username);
  // Sign-in checks the password slowly on purpose, and the specs sign in side by side.
  await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
}

/** Waits for the streamed table to hold exactly these requests, in this order. */
async function expectRowNumbers(page: Page, numbers: string[]) {
  await expect(rows(page)).toHaveCount(numbers.length);
  expect(await rowNumbers(page)).toEqual(numbers);
}

async function rowNumbers(page: Page) {
  return rows(page).evaluateAll((trs) => trs.map((tr) => (tr as HTMLElement).dataset.request));
}

/** The figure tiles on the overview, by label. */
async function figures(page: Page) {
  return main(page)
    .locator("section:is([aria-labelledby='open-now'], [aria-labelledby='closed-30']) dl > div")
    .evaluateAll((divs) =>
      Object.fromEntries(
        divs.map((d) => [
          d.querySelector("dt")!.textContent!.trim(),
          d.querySelector("dd")!.textContent!.trim(),
        ]),
      ),
    );
}

test.describe("the admin overview", () => {
  test("shows the database's own figures and leads into the requests behind them", async ({
    page,
  }, info) => {
    // The figures are read until two database reads around the page agree.
    test.setTimeout(120_000);
    const project = info.project.name;
    await signInAdmin(page, project);
    await settle(page);
    await expect(main(page).getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();

    // Other specs change requests meanwhile, so here the figures are only checked for their
    // shape; "@quiet" below compares them with the database once every writer has finished.
    // The figures stream in after the page, so wait for them.
    // The figures stream in after sign-in. The query takes milliseconds, but in a full run
    // (three sizes at once, each sign-in hashing at full cost) the stream has taken over 5 s.
    await expect
      .poll(async () => Object.keys(await figures(page)), { timeout: 15_000 })
      .toEqual(["Pending", "In progress", "Completed", "Rejected"]);
    for (const value of Object.values(await figures(page))) expect(value).toMatch(/^[\d,]+$/);
    await expect(main(page).getByText(/accounts:/)).toHaveText(
      /^[\d,]+ requests? in all\. [\d,]+ accounts: [\d,]+ students, [\d,]+ staff, [\d,]+ admins active; [\d,]+ deactivated\. Manage accounts$/,
    );

    await expect(main(page).getByRole("heading", { name: "Weekly flow" })).toBeVisible();
    await expect(main(page).getByRole("figure")).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "overview", project);

    // The department's name opens its requests in All requests, every one of them its own.
    const desk = facts(project).desk;
    await main(page).getByRole("link", { name: desk.name, exact: true }).first().click();
    await expect(page).toHaveURL(`/admin/requests?department=${desk.id}`);
    await expect(async () => {
      const open = facts(project).desk.requests.filter(
        (r) => r.status === "PENDING" || r.status === "IN_PROGRESS",
      );
      await page.reload();
      await expectRowNumbers(
        page,
        open.map((r) => r.requestNumber),
      );
    }).toPass({ timeout: 30_000 });
    // The navigation marks All requests as where the admin is (on phones it is in the menu).
    await expect(page.locator('a[href="/admin/requests"][aria-current="page"]')).not.toHaveCount(0);
  });

  // Runs only in the "quiet" project, after desktop, tablet and mobile have finished, so no
  // other spec changes requests or accounts while the page and the database are compared.
  test("shows exactly the database's own figures @quiet", async ({ page }) => {
    const project = "desktop";
    await signInAdmin(page, project);
    await settle(page);
    // Two reads around the page still have to agree, in case anything is still settling.
    await expect(async () => {
      const before = facts(project).figures;
      await page.reload();
      await settle(page);
      // The figures stream in behind the skeleton and can appear just after "load": wait
      // for all four before reading them, or every retry's reload restarts the race.
      await expect(
        main(page).locator(
          "section:is([aria-labelledby='open-now'], [aria-labelledby='closed-30']) dl > div",
        ),
      ).toHaveCount(4);
      const shown = await figures(page);
      const summary = await main(page)
        .getByText(/accounts:/)
        .textContent();
      expect(facts(project).figures).toEqual(before);
      expect(shown).toEqual({
        Pending: count(before.PENDING),
        "In progress": count(before.IN_PROGRESS),
        Completed: count(before.COMPLETED),
        Rejected: count(before.REJECTED),
      });
      const u = before.users;
      expect(summary).toBe(
        `${count(before.total)} requests in all. ${count(u.total)} accounts: ${count(u.students)} students, ${count(u.staff)} staff, ${count(u.admins)} admins active; ${count(u.inactive)} deactivated. Manage accounts`,
      );
      await expect(
        main(page).getByText(/aren’t assigned to anyone yet|isn’t assigned/),
      ).toContainText(count(before.unassigned));
    }).toPass({ timeout: 30_000 });
  });

  test("the waiting-longest list opens a request at its assignment panel", async ({
    page,
  }, info) => {
    await signInAdmin(page, info.project.name);
    // The figures stream in after the page's frame; under a full parallel run the server is
    // busy with the other projects' sign-ins (slow on purpose), as for signInAdmin.
    await expect(main(page).getByRole("heading", { name: "Waiting longest" })).toBeVisible({
      timeout: 20_000,
    });
    const first = main(page)
      .getByRole("link", { name: /^Assign staff to REQ-/ })
      .first();
    const label = (await first.getAttribute("aria-label"))!;
    const number = label.replace("Assign staff to ", "");
    await first.click();
    await expect(page).toHaveURL(`/requests/${number}#assign`);
    await expect(assignPanel(page)).toBeVisible();
    await expect(assignPanel(page).getByRole("heading", { name: "Assign" })).toBeVisible();
    // Keyboard users land on the list itself, not only a scrolled page.
    await expect(assignPanel(page).getByLabel("Assign to")).toBeFocused();
  });
});

test.describe("All requests", () => {
  test("lists every department's requests with search, filters and sorting", async ({
    page,
  }, info) => {
    const project = info.project.name;
    await signInAdmin(page, project);
    await page.goto("/admin/requests");
    await settle(page);
    await expect(main(page).getByRole("heading", { level: 1, name: "All requests" })).toBeVisible();
    await expect(main(page).getByTestId("result-count")).toHaveText(
      /^Showing 1–\d+ of \d+ requests?\.$/,
    );
    await expectAccessibleAndFitting(page);
    await capture(page, "all-requests", project);

    // Every status, one department, oldest first: exactly its requests, in the database's order.
    const desk = facts(project).desk;
    await page.goto(`/admin/requests?department=${desk.id}&status=all`);
    await expectRowNumbers(
      page,
      desk.requests.map((r) => r.requestNumber),
    );
    await page.goto(`/admin/requests?department=${desk.id}&status=all&sort=newest`);
    await expectRowNumbers(page, desk.requests.map((r) => r.requestNumber).toReversed());

    // The search form: a request number, among every status.
    const done = desk.requests.find((r) => r.status === "COMPLETED")!;
    await page.goto("/admin/requests");
    const search = main(page).getByRole("search");
    await search.getByLabel("Search").fill(done.requestNumber);
    await search.getByLabel("Status").selectOption("all");
    await search.getByRole("button", { name: "Show requests" }).click();
    await expect(page).toHaveURL(/\/admin\/requests\?q=REQ-[\d-]+&status=all&/);
    await expectRowNumbers(page, [done.requestNumber]);
    await expect(rows(page).first()).toContainText(done.title);
    await expect(rows(page).first()).toContainText(desk.name);

    // A student's name finds their requests; a search that finds nothing says so.
    await page.goto(
      `/admin/requests?q=${encodeURIComponent(done.student)}&status=all&department=${desk.id}`,
    );
    await expectRowNumbers(
      page,
      desk.requests.map((r) => r.requestNumber),
    );
    await page.goto("/admin/requests?q=no-such-request-anywhere");
    await expect(main(page).getByText("No requests match", { exact: true })).toBeVisible();
    await main(page).getByRole("link", { name: "Clear the filters" }).click();
    await expect(page).toHaveURL(/\/admin\/requests$/);
    await expect(rows(page).first()).toBeVisible();
  });

  test("students and staff can't reach the admin pages or an admin's tools", async ({
    page,
  }, info) => {
    const o = accountsFor(info.project.name).oversight;
    const desk = facts(info.project.name).desk;
    const theirs = desk.requests[4]!;

    await signInFrom(page, "Student", o.student.code);
    await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
    for (const path of ["/admin", "/admin/requests", "/admin/requests?department=1"]) {
      expect((await page.goto(path))!.status()).toBe(404);
    }
    await page.goto(`/requests/${theirs.requestNumber}`);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(theirs.title);
    await expect(assignPanel(page)).toHaveCount(0);
    await page.context().clearCookies();

    await signInFrom(page, "Staff and admin", o.second.username);
    await expect(page).toHaveURL(/\/queue$/, { timeout: 20_000 });
    for (const path of ["/admin", "/admin/requests"]) {
      expect((await page.goto(path))!.status()).toBe(404);
    }
    await page.goto(`/requests/${desk.requests[0]!.requestNumber}`);
    await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
    await expect(assignPanel(page)).toHaveCount(0);
  });
});

test.describe("an admin's work on a request", () => {
  test("assigns it only to active staff of its department, and both people hear about it", async ({
    page,
  }, info) => {
    const project = info.project.name;
    const o = accountsFor(project).oversight;
    const r = deskRequest(project, OVERSIGHT_REQUESTS[0].title);
    await signInAdmin(page, project);
    await page.goto(`/requests/${r.requestNumber}`);
    await settle(page);
    // The navigation marks All requests as where the admin is (on phones it is in the menu).
    await expect(page.locator('a[href="/admin/requests"][aria-current="page"]')).not.toHaveCount(0);
    await expect(main(page).getByText("Not assigned yet.")).toBeVisible();

    // The list holds the department's active staff and nobody else.
    const select = assignPanel(page).getByLabel("Assign to");
    const options = await select.locator("option").allTextContents();
    expect(options[0]).toBe("Choose a staff member");
    expect(options.slice(1).map((t) => t.replace(/ \(.*\)$/, ""))).toEqual(
      [o.first.name, o.second.name].toSorted(),
    );
    expect(options.join(" ")).not.toContain(o.gone.name);

    // Nothing chosen: said beside the list, and nothing is sent.
    await assignPanel(page).getByRole("button", { name: "Assign" }).click();
    await expect(assignPanel(page).getByText("Choose who should handle it.")).toBeVisible();
    await expect(select).toBeFocused();
    await expectAccessibleAndFitting(page);
    await capture(page, "assign", project);

    await select.selectOption({ label: options.find((t) => t.startsWith(o.first.name))! });
    await assignPanel(page).getByRole("button", { name: "Assign" }).click();
    await expect(page).toHaveURL(`/requests/${r.requestNumber}`);
    await expect(
      main(page).getByText(`Assigned to ${o.first.name}`, { exact: true }),
    ).toBeVisible();
    await expect(assignPanel(page).getByRole("heading", { name: "Reassign" })).toBeVisible();

    const after = deskRequest(project, r.title);
    expect(after.assignee?.username).toBe(o.first.username);
    expect(after.history.at(-1)).toEqual({
      kind: "ASSIGNED",
      from: null,
      to: null,
      assignedTo: o.first.username,
      by: "ADMIN",
    });
    expect(after.notifications).toEqual([
      {
        message: `${accountsFor(project).admin.name} assigned you ${r.requestNumber}: “${r.title}”.`,
        to: o.first.username,
      },
      {
        message: `Your request ${r.requestNumber}: “${r.title}” was assigned to ${o.first.name}.`,
        to: o.student.code,
      },
    ]);
    expect(facts(project).audit).toContainEqual({
      action: "REQUEST_ASSIGNED",
      detail: expect.stringMatching(new RegExp(`^${r.requestNumber} >`)),
      by: "ADMIN",
    });

    // The notice was for that moment: a reload doesn't bring it back.
    await page.reload();
    await expect(main(page).getByText(`Assigned to ${o.first.name}`, { exact: true })).toHaveCount(
      0,
    );
  });

  test("a second assignment made on a stale page is refused, never applied on top", async ({
    page,
  }, info) => {
    const project = info.project.name;
    const o = accountsFor(project).oversight;
    const r = deskRequest(project, OVERSIGHT_REQUESTS[1].title);
    await signInAdmin(page, project);
    const other = await page.context().newPage();
    for (const p of [page, other]) await p.goto(`/requests/${r.requestNumber}`);

    const pick = async (p: Page, name: string) => {
      const select = assignPanel(p).getByLabel("Assign to");
      // The panel streams in after the page loads: wait for the person's option before reading
      // its label (an empty list would choose nothing, and the form rightly refuses that).
      const option = select.locator("option").filter({ hasText: `${name} (` });
      await expect(option).toHaveCount(1);
      const label = (await option.textContent())!;
      await select.selectOption({ label });
      await assignPanel(p).getByRole("button", { name: "Assign" }).click();
    };
    await pick(page, o.first.name);
    await expect(
      main(page).getByText(`Assigned to ${o.first.name}`, { exact: true }),
    ).toBeVisible();
    await pick(other, o.second.name);
    await expect(formAlert(other)).toContainText("This request was assigned by someone else");
    await expect(
      assignPanel(other).getByRole("link", { name: "Reload this request" }),
    ).toBeVisible();

    const after = deskRequest(project, r.title);
    expect(after.assignee?.username).toBe(o.first.username);
    expect(after.history.filter((h) => h.kind === "ASSIGNED")).toHaveLength(1);
    expect(after.notifications.map((n) => n.to)).not.toContain(o.second.username);

    await assignPanel(other).getByRole("link", { name: "Reload this request" }).click();
    await expect(assignPanel(other)).toContainText(`${o.first.name} has it now.`);
  });

  test("changes its status and reassigns it, telling the student and the assignee", async ({
    page,
  }, info) => {
    const project = info.project.name;
    const o = accountsFor(project).oversight;
    const r = deskRequest(project, OVERSIGHT_REQUESTS[2].title);
    await signInAdmin(page, project);
    await page.goto(`/requests/${r.requestNumber}`);
    await expect(main(page).getByText(`${o.first.name} has this request`)).toBeVisible();

    const nextStep = main(page).getByRole("region", { name: "Next step" });
    await expect(nextStep).toContainText(
      `${o.student.name} and ${o.first.name} get a notification`,
    );
    await nextStep.getByRole("button", { name: "Mark in progress" }).click();
    await expect(page).toHaveURL(`/requests/${r.requestNumber}`);
    await expect(
      main(page).getByText(`${o.student.name} and ${o.first.name} got a notification.`),
    ).toBeVisible();
    let after = deskRequest(project, r.title);
    expect(after.status).toBe("IN_PROGRESS");
    expect(after.history.at(-1)).toMatchObject({
      kind: "STATUS_CHANGED",
      from: "PENDING",
      to: "IN_PROGRESS",
      by: "ADMIN",
    });
    expect(after.notifications.map((n) => n.to).toSorted()).toEqual(
      [o.first.username, o.student.code].toSorted(),
    );
    // The student isn't told the admin "started work": the assignee does the work.
    expect(after.notifications.find((n) => n.to === o.student.code)!.message).toBe(
      `Your request ${r.requestNumber}: “${r.title}” is now in progress.`,
    );
    expect(facts(project).audit).toContainEqual({
      action: "REQUEST_STATUS_CHANGED",
      detail: `${r.requestNumber} PENDING>IN_PROGRESS`,
      by: "ADMIN",
    });

    // Reassigning: the list leaves out who has it now.
    const select = assignPanel(page).getByLabel("Give it to");
    const options = await select.locator("option").allTextContents();
    expect(options.join(" ")).not.toContain(o.first.name);
    await select.selectOption({ label: options.find((t) => t.startsWith(o.second.name))! });
    await assignPanel(page).getByRole("button", { name: "Reassign" }).click();
    await expect(
      main(page).getByText(`Assigned to ${o.second.name}`, { exact: true }),
    ).toBeVisible();
    after = deskRequest(project, r.title);
    expect(after.assignee?.username).toBe(o.second.username);
    expect(after.history.at(-1)).toMatchObject({ kind: "ASSIGNED", assignedTo: o.second.username });
    // Design §6.6: the new assignee and the student hear about it; the previous one doesn't.
    expect(
      after.notifications
        .slice(2)
        .map((n) => n.to)
        .toSorted(),
    ).toEqual([o.second.username, o.student.code].toSorted());
    await capture(page, "reassigned", project);
  });

  test("comments, and both the student and the assignee are told", async ({ page }, info) => {
    const project = info.project.name;
    const o = accountsFor(project).oversight;
    const r = deskRequest(project, OVERSIGHT_REQUESTS[3].title);
    await signInAdmin(page, project);
    await page.goto(`/requests/${r.requestNumber}`);
    const text = `Admin note ${project}: the new board arrives on Monday.`;
    await main(page).getByLabel("Your comment").fill(text);
    await main(page).getByRole("button", { name: "Post comment" }).click();
    await expect(page).toHaveURL(new RegExp(`/requests/${r.requestNumber}#event-c\\d+$`));
    await expect(
      main(page)
        .getByRole("status")
        .getByText(`${o.student.name} and ${o.second.name} will get a notification.`),
    ).toBeVisible();
    await expect(main(page).getByText(text)).toBeVisible();

    const after = deskRequest(project, r.title);
    expect(after.comments.at(-1)).toEqual({ content: text, by: "ADMIN" });
    expect(after.notifications.map((n) => n.to).toSorted()).toEqual(
      [o.second.username, o.student.code].toSorted(),
    );
  });
});
