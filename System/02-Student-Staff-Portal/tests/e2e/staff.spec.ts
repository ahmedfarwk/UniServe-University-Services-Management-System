import type { Page } from "@playwright/test";

import { accountsFor, QUEUE_STUDENT_COMMENTS } from "./accounts";
import { expect, test } from "./fixtures";
import {
  capture as captureIn,
  expectAccessibleAndFitting,
  formAlert,
  settle,
  signInAs,
  readStaffFacts,
} from "./helpers";

/**
 * Batch B6 end to end: the staff queue and processing a request, against the test database
 * at desktop, tablet and phone sizes. Queue Desk is only read, so its counts never move;
 * every change happens on Works Desk, one request per test, and is checked in the database.
 * Set CAPTURE_SCREENSHOTS=1 to save screenshots.
 */
const capture = (page: Page, name: string, project: string) =>
  captureIn(page, "docs/screenshots/b6-staff", name, project);

type StaffRequest = {
  requestNumber: string;
  title: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "REJECTED";
  rejectionReason: string | null;
  mine: boolean;
  assignee: string | null;
  student: { fullName: string; studentCode: string };
  comments: { content: string; byMe: boolean }[];
  statusChanges: { from: string; to: string; byMe: boolean; note: string | null }[];
  toStudent: string[];
};
type StaffFacts = {
  fullName: string;
  department: string;
  requests: StaffRequest[];
  unread: number;
  notifications: { message: string; isRead: boolean; requestNumber: string }[];
  audit: string[];
};
const facts = (username: string) => readStaffFacts<StaffFacts>(username);
const request = (username: string, title: string) =>
  facts(username).requests.find((r) => r.title === title)!;
const isOpen = (r: StaffRequest) => r.status === "PENDING" || r.status === "IN_PROGRESS";

const main = (page: Page) => page.getByRole("main");
const rows = (page: Page) => main(page).locator("tbody tr");
const nextStep = (page: Page) => main(page).getByRole("region", { name: "Next step" });

async function signInStaff(page: Page, username: string) {
  await signInAs(page, "Staff and admin", username);
  // Sign-in checks the password slowly on purpose, and the specs sign in side by side.
  await expect(page).toHaveURL(/\/queue$/, { timeout: 20_000 });
}

async function expectRows(page: Page, numbers: string[]) {
  await expect(rows(page)).toHaveCount(numbers.length);
  expect(await rows(page).evaluateAll((trs) => trs.map((tr) => tr.dataset.request))).toEqual(
    numbers,
  );
}

test.describe("the staff queue", () => {
  test("'Assigned to me' lists my open requests, waiting longest first", async ({ page }, info) => {
    const q = accountsFor(info.project.name).queue;
    const f = facts(q.reader.username);
    const mine = f.requests.filter((r) => r.mine && isOpen(r));
    await signInStaff(page, q.reader.username);
    await settle(page);

    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(`${q.desk} queue`);
    const views = main(page).getByRole("navigation", { name: "Queue views" });
    await expect(views.getByRole("link", { name: /Assigned to me/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(views.getByRole("link", { name: /Assigned to me/ })).toContainText(
      String(mine.length),
    );
    await expectRows(
      page,
      mine.map((r) => r.requestNumber),
    );
    for (const [n, r] of mine.entries()) {
      const row = rows(page).nth(n);
      await expect(row).toContainText(r.title);
      await expect(row).toContainText(r.student.fullName);
      await expect(row).toContainText(r.student.studentCode);
      await expect(row).toContainText("You");
    }
    await expect(main(page).getByTestId("queue-summary")).toContainText(
      `${f.requests.filter(isOpen).length} open requests in ${q.desk}, ${mine.length} assigned to you.`,
    );
    await expectAccessibleAndFitting(page);
    await capture(page, "queue-mine", info.project.name);
  });

  test("'My department' shows every open request and who has it; another desk's never", async ({
    page,
  }, info) => {
    const q = accountsFor(info.project.name).queue;
    const f = facts(q.reader.username);
    const open = f.requests.filter(isOpen);
    const unassigned = open.filter((r) => r.assignee === null);
    await signInStaff(page, q.reader.username);
    await main(page)
      .getByRole("navigation", { name: "Queue views" })
      .getByRole("link", { name: /My department/ })
      .click();
    await expect(page).toHaveURL("/queue?view=department");
    await settle(page);

    await expectRows(
      page,
      open.map((r) => r.requestNumber),
    );
    for (const r of open) {
      const row = rows(page).filter({ hasText: r.requestNumber });
      await expect(row).toContainText(
        r.mine ? "You" : r.assignee ? r.assignee : "Not assigned yet",
      );
    }
    await expect(main(page).getByTestId("queue-summary")).toContainText(
      `${unassigned.length} aren’t assigned to anyone yet; an administrator assigns them.`,
    );
    for (const r of facts(q.worker.username).requests) {
      await expect(main(page).getByText(r.title)).toHaveCount(0);
    }
    await expectAccessibleAndFitting(page);
    await capture(page, "queue-department", info.project.name);

    await main(page).getByLabel("Only requests nobody is assigned to yet").check();
    await main(page).getByRole("button", { name: "Show requests" }).click();
    await expect(page).toHaveURL(/\/queue\?view=department&.*unassigned=1/);
    await expectRows(
      page,
      unassigned.map((r) => r.requestNumber),
    );
  });

  test("search, status and sort, and a search that finds nothing", async ({ page }, info) => {
    const q = accountsFor(info.project.name).queue;
    const f = facts(q.reader.username);
    await signInStaff(page, q.reader.username);
    await page.goto("/queue?view=department");

    // Every request of the department, found by the student's code, newest first.
    await main(page).getByLabel("Search by request, student or service").fill(q.student.code);
    await main(page).getByLabel("Status").selectOption("all");
    await main(page).getByLabel("Sort").selectOption("newest");
    await main(page).getByRole("button", { name: "Show requests" }).click();
    await expect(page).toHaveURL(
      `/queue?view=department&q=${q.student.code}&status=all&sort=newest`,
    );
    await expectRows(page, f.requests.map((r) => r.requestNumber).toReversed());

    await main(page).getByLabel("Status").selectOption("COMPLETED");
    await main(page).getByRole("button", { name: "Show requests" }).click();
    await expectRows(
      page,
      f.requests.filter((r) => r.status === "COMPLETED").map((r) => r.requestNumber),
    );

    await main(page).getByLabel("Search by request, student or service").fill("no such request");
    await main(page).getByRole("button", { name: "Show requests" }).click();
    await expect(main(page).getByText("No requests match")).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "queue-no-match", info.project.name);
    await main(page).getByRole("link", { name: "Clear the filters" }).click();
    await expect(page).toHaveURL("/queue?view=department");
  });

  test("students, admins and signed-out visitors can't open the queue", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    await page.goto("/queue?view=department");
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent("/queue?view=department")}`);
    await signInAs(page, "Student", a.queue.student.code);
    await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
    expect((await page.goto("/queue"))!.status()).toBe(404);
    await page.context().clearCookies();
    await signInAs(page, "Staff and admin", a.admin.username);
    await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
    expect((await page.goto("/queue"))!.status()).toBe(404);
  });
});

test.describe("a request in the staff member's department", () => {
  test("a colleague's request can be read, not changed", async ({ page }, info) => {
    const q = accountsFor(info.project.name).queue;
    const r = facts(q.reader.username).requests.find((x) => !x.mine && x.assignee !== null)!;
    await signInStaff(page, q.reader.username);
    await page.goto("/queue?view=department");
    await main(page).getByRole("link", { name: r.title, exact: true }).click();
    await expect(page).toHaveURL(`/requests/${r.requestNumber}`);
    await settle(page);

    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(r.title);
    await expect(main(page).getByRole("link", { name: "Queue", exact: true })).toHaveAttribute(
      "href",
      "/queue",
    );
    await expect(main(page).getByRole("region", { name: "Progress" })).toContainText(
      `${r.assignee} has this request. Only they can change its status or comment.`,
    );
    await expect(nextStep(page)).toHaveCount(0);
    await expect(main(page).getByRole("textbox")).toHaveCount(0);
    await expect(
      main(page).getByRole("heading", { name: "Only the assigned staff member can comment" }),
    ).toBeVisible();
    const details = main(page).getByRole("complementary", { name: "Request details" });
    await expect(details).toContainText(r.student.fullName);
    await expect(details).toContainText(r.student.studentCode);
    await expectAccessibleAndFitting(page);
    await capture(page, "request-colleague", info.project.name);
  });

  test("another department's request is not found, both ways", async ({ page }, info) => {
    const q = accountsFor(info.project.name).queue;
    const works = facts(q.worker.username).requests[0]!;
    const desk = facts(q.reader.username).requests[0]!;
    await signInStaff(page, q.reader.username);
    expect((await page.goto(`/requests/${works.requestNumber}`))!.status()).toBe(404);
    await expect(page.getByText(works.title)).toHaveCount(0);
    await page.context().clearCookies();
    await signInStaff(page, q.worker.username);
    expect((await page.goto(`/requests/${desk.requestNumber}`))!.status()).toBe(404);
  });
});

test.describe("processing a request", () => {
  test("start work, then complete it after confirming", async ({ page }, info) => {
    const q = accountsFor(info.project.name).queue;
    const r = request(q.worker.username, "Start and finish this request");
    await signInStaff(page, q.worker.username);
    await main(page).getByRole("link", { name: r.title, exact: true }).click();
    await expect(page).toHaveURL(`/requests/${r.requestNumber}`);
    await settle(page);
    await expect(main(page).getByRole("region", { name: "Progress" })).toContainText(
      "Assigned to you.",
    );
    await expectAccessibleAndFitting(page);
    await capture(page, "request-assigned", info.project.name);

    await nextStep(page).getByRole("button", { name: "Start work" }).click();
    await expect(main(page).getByText("Status changed to In progress")).toBeVisible();
    await expect(main(page).getByText(`${r.student.fullName} got a notification.`)).toBeVisible();
    // The one-time flag leaves the address, so a reload doesn't announce the change again.
    await expect(page).toHaveURL(`/requests/${r.requestNumber}`);
    await page.reload();
    await expect(nextStep(page).getByRole("button", { name: "Mark completed" })).toBeVisible();
    await expect(main(page).getByText("Status changed to In progress")).toHaveCount(0);

    // Completing asks once more; Cancel goes back to the button that asked.
    const complete = nextStep(page).getByRole("button", { name: "Mark completed" });
    await complete.click();
    await expect(
      nextStep(page).getByRole("heading", { name: "Mark this request completed?" }),
    ).toBeFocused();
    await expectAccessibleAndFitting(page);
    await capture(page, "status-confirm-complete", info.project.name);
    await nextStep(page).getByRole("button", { name: "Cancel" }).click();
    await expect(complete).toBeFocused();
    await complete.click();
    await nextStep(page).getByRole("button", { name: "Yes, mark completed" }).click();
    await expect(main(page).getByText("Status changed to Completed")).toBeVisible();
    await expect(nextStep(page)).toHaveCount(0);
    await expect(main(page).getByRole("heading", { name: "Closed for comments" })).toBeVisible();

    const after = request(q.worker.username, r.title);
    expect(after.status).toBe("COMPLETED");
    expect(after.statusChanges.slice(-2)).toEqual([
      { from: "PENDING", to: "IN_PROGRESS", byMe: true, note: null },
      { from: "IN_PROGRESS", to: "COMPLETED", byMe: true, note: null },
    ]);
    expect(after.toStudent.some((m) => m.includes("started work on your request"))).toBe(true);
    expect(after.toStudent.some((m) => m.includes("was completed"))).toBe(true);
    const audit = facts(q.worker.username).audit;
    expect(audit).toContain(`${r.requestNumber} PENDING>IN_PROGRESS`);
    expect(audit).toContain(`${r.requestNumber} IN_PROGRESS>COMPLETED`);
    await capture(page, "request-completed", info.project.name);
  });

  test("rejecting needs a reason, which the student then reads", async ({ page }, info) => {
    const q = accountsFor(info.project.name).queue;
    const r = request(q.worker.username, "Reject this request with a reason");
    const reason = "Room bookings are handled by the faculty office, not Works Desk.";
    await signInStaff(page, q.worker.username);
    await page.goto(`/requests/${r.requestNumber}`);
    await settle(page);

    await nextStep(page).getByRole("button", { name: "Reject request" }).click();
    const field = nextStep(page).getByLabel("Reason for rejecting");
    await expect(field).toBeFocused();
    await nextStep(page).getByRole("button", { name: "Reject request" }).click();
    await expect(nextStep(page)).toContainText("Write the reason the student will read.");
    await expect(field).toBeFocused();
    await field.fill("Busy");
    await nextStep(page).getByRole("button", { name: "Reject request" }).click();
    await expect(nextStep(page)).toContainText(
      "Give the student a reason of at least 5 characters.",
    );
    await expectAccessibleAndFitting(page);
    await capture(page, "status-reject-form", info.project.name);
    expect(request(q.worker.username, r.title).status).toBe("PENDING");

    // Cancel puts the message away with the form; reopening starts clean.
    await nextStep(page).getByRole("button", { name: "Cancel" }).click();
    await expect(nextStep(page).getByRole("button", { name: "Reject request" })).toBeFocused();
    await nextStep(page).getByRole("button", { name: "Reject request" }).click();
    await expect(nextStep(page)).not.toContainText("at least 5 characters");
    await expect(field).toHaveValue("Busy");

    await field.fill(reason);
    await nextStep(page).getByRole("button", { name: "Reject request" }).click();
    await expect(main(page).getByRole("region", { name: "Why it was rejected" })).toContainText(
      reason,
    );
    const after = request(q.worker.username, r.title);
    expect(after.status).toBe("REJECTED");
    expect(after.rejectionReason).toBe(reason);
    expect(after.statusChanges.at(-1)).toEqual({
      from: "PENDING",
      to: "REJECTED",
      byMe: true,
      note: reason,
    });
    expect(after.toStudent.some((m) => m.includes("was rejected"))).toBe(true);
    await expectAccessibleAndFitting(page);
    await capture(page, "request-rejected", info.project.name);
  });

  test("a change made in another tab is a conflict, never a second change", async ({
    page,
    context,
  }, info) => {
    const q = accountsFor(info.project.name).queue;
    const r = request(q.worker.username, "Open this request in two tabs");
    await signInStaff(page, q.worker.username);
    await page.goto(`/requests/${r.requestNumber}`);
    await settle(page);

    const other = await context.newPage();
    await other.goto(`/requests/${r.requestNumber}`);
    await nextStep(other).getByRole("button", { name: "Mark completed" }).click();
    await nextStep(other).getByRole("button", { name: "Yes, mark completed" }).click();
    await expect(main(other).getByText("Status changed to Completed")).toBeVisible();
    await other.close();

    // The first tab still shows In progress; rejecting from it changes nothing.
    await nextStep(page).getByRole("button", { name: "Reject request" }).click();
    await nextStep(page).getByLabel("Reason for rejecting").fill("Not something we can fix.");
    await nextStep(page).getByRole("button", { name: "Reject request" }).click();
    await expect(formAlert(page)).toContainText("This request was updated by someone else");
    await expect(formAlert(page)).toBeFocused();
    // The out-of-date buttons are gone; the alert offers the reload itself.
    await expect(nextStep(page).getByRole("button")).toHaveCount(0);
    await expectAccessibleAndFitting(page);
    await capture(page, "status-conflict", info.project.name);
    await formAlert(page).getByRole("link", { name: "Reload this request" }).click();
    await expect(main(page).getByRole("region", { name: "Progress" })).toContainText("Completed.");
    await expect(nextStep(page)).toHaveCount(0);

    const after = request(q.worker.username, r.title);
    expect(after.status).toBe("COMPLETED");
    expect(after.statusChanges.filter((c) => c.from === "IN_PROGRESS")).toHaveLength(1);
  });

  test("a student's comment arrives as a notification, and the reply reaches the student", async ({
    page,
  }, info) => {
    const q = accountsFor(info.project.name).queue;
    const title = "Answer the student on this request";
    const r = request(q.worker.username, title);
    const reply = "We replace the access point on Monday morning.";
    await signInStaff(page, q.worker.username);

    await page.goto("/notifications");
    await settle(page);
    const item = main(page).getByRole("listitem").filter({ hasText: r.requestNumber });
    await expect(item).toContainText(`${r.student.fullName} commented on ${r.requestNumber}`);
    await expectAccessibleAndFitting(page);
    await capture(page, "staff-notifications", info.project.name);
    await item.getByRole("link").first().click();
    await expect(page).toHaveURL(`/requests/${r.requestNumber}`);
    await settle(page);
    expect(
      facts(q.worker.username).notifications.find((n) => n.requestNumber === r.requestNumber)!
        .isRead,
    ).toBe(true);

    await expect(main(page).getByRole("region", { name: "History and comments" })).toContainText(
      QUEUE_STUDENT_COMMENTS[title],
    );
    await main(page).getByLabel("Your comment").fill(reply);
    await main(page).getByRole("button", { name: "Post comment" }).click();
    await expect(page).toHaveURL(new RegExp(`/requests/${r.requestNumber}#event-c\\d+$`));
    await expect(
      main(page).getByText(`${r.student.fullName} will get a notification.`),
    ).toBeVisible();
    await expect(main(page).getByRole("region", { name: "History and comments" })).toContainText(
      reply,
    );
    const after = request(q.worker.username, title);
    expect(after.comments.at(-1)).toEqual({ content: reply, byMe: true });
    expect(
      after.toStudent.some((m) => m.includes(`replied on your request ${r.requestNumber}`)),
    ).toBe(true);
    await expectAccessibleAndFitting(page);
    await capture(page, "request-replied", info.project.name);
  });
});
