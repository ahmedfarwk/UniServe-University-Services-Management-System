import type { Page } from "@playwright/test";

import {
  accountsFor,
  DETAIL_REQUESTS,
  OWNER_REQUEST_TITLE,
  REJECTION_REASON,
  STAFF_QUESTION,
  STUDENT_ANSWER,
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
 * Batch B5 end to end: a student's request page, against the test database at desktop, tablet
 * and phone sizes. Every comment the browser posts is checked in the database itself.
 * Set CAPTURE_SCREENSHOTS=1 to save screenshots.
 */
const capture = (page: Page, name: string, project: string) =>
  captureIn(page, "docs/screenshots/b5-details", name, project);

type StoredRequest = {
  requestNumber: string;
  title: string;
  description: string;
  status: string;
  location: string | null;
  service: string;
  department: string;
  assignee: string | null;
  rejectionReason: string | null;
  comments: { content: string; byStudent: boolean }[];
  notifiedOthers: number;
};
type Facts = { requests: StoredRequest[]; unread: number };
const dbFacts = (code: string) => readDbFacts<Facts>(code);
const stored = (code: string, title: string) =>
  dbFacts(code).requests.find((r) => r.title === title)!;

const main = (page: Page) => page.getByRole("main");
const timeline = (page: Page) => main(page).getByRole("region", { name: "History and comments" });

async function signInStudent(page: Page, code: string) {
  // Several tests sign the same reader in at once. Sign-in counts an attempt as failed until it
  // succeeds (so parallel guessing is throttled), and five in flight from one client would block
  // the account: each worker signs in from an address of its own.
  const { parallelIndex, project } = test.info();
  const base = { desktop: 0, tablet: 40, mobile: 80 }[project.name] ?? 120;
  await page.context().setExtraHTTPHeaders({
    "x-forwarded-for": `203.0.113.${base + parallelIndex + 1}`,
  });
  await signInAs(page, "Student", code);
  // Sign-in checks the password slowly on purpose, and the specs sign in side by side.
  await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
}

test.describe("a request's own page", () => {
  test("opens from My Requests and shows everything the database holds", async ({ page }, info) => {
    const { reader } = accountsFor(info.project.name).details;
    const r = stored(reader.code, DETAIL_REQUESTS.inProgress.title);
    await signInStudent(page, reader.code);
    await page.goto("/requests");
    await main(page).getByRole("link", { name: r.title, exact: true }).click();
    await expect(page).toHaveURL(`/requests/${r.requestNumber}`);
    await settle(page);

    await expect(page).toHaveTitle(new RegExp(r.requestNumber));
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(r.title);
    await expect(main(page).getByText(r.requestNumber).first()).toBeVisible();
    const details = main(page).getByRole("complementary", { name: "Request details" });
    for (const value of [r.service, r.department, r.assignee!, r.description]) {
      await expect(details.getByText(value, { exact: true })).toBeVisible();
    }
    await expect(main(page).getByRole("region", { name: "Progress" })).toContainText(
      `${r.assignee} in ${r.department} is working on it.`,
    );

    // The timeline: sent, assigned, started, then the conversation in order.
    const items = timeline(page).getByRole("listitem");
    await expect(items.nth(0)).toContainText("You submitted the request");
    await expect(timeline(page)).toContainText(`assigned it to ${r.assignee}`);
    await expect(timeline(page)).toContainText("changed the status to");
    const text = await timeline(page).innerText();
    expect(text.indexOf(STAFF_QUESTION)).toBeGreaterThan(-1);
    expect(text.indexOf(STAFF_QUESTION)).toBeLessThan(text.indexOf(STUDENT_ANSWER));
    expect(r.comments.map((c) => c.content)).toEqual([STAFF_QUESTION, STUDENT_ANSWER]);

    await expect(main(page).getByLabel("Your comment")).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "details-in-progress", info.project.name);
  });

  test("opens from Home's recent requests", async ({ page }, info) => {
    const { reader } = accountsFor(info.project.name).details;
    await signInStudent(page, reader.code);
    await main(page)
      .getByRole("region", { name: "Recent requests" })
      .getByRole("link", { name: DETAIL_REQUESTS.rejected.title })
      .click();
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(
      DETAIL_REQUESTS.rejected.title,
    );
  });

  test("a rejected request shows why, and takes no more comments", async ({ page }, info) => {
    const { reader } = accountsFor(info.project.name).details;
    const r = stored(reader.code, DETAIL_REQUESTS.rejected.title);
    await signInStudent(page, reader.code);
    await page.goto(`/requests/${r.requestNumber}`);
    await settle(page);
    const why = main(page).getByRole("region", { name: "Why it was rejected" });
    await expect(why).toContainText(REJECTION_REASON);
    expect(r.rejectionReason).toBe(REJECTION_REASON);
    await expect(main(page).getByText("Closed for comments")).toBeVisible();
    await expect(main(page).getByLabel("Your comment")).toHaveCount(0);
    await expectAccessibleAndFitting(page);
    await capture(page, "details-rejected", info.project.name);
  });

  test("a completed request takes no more comments", async ({ page }, info) => {
    const { reader } = accountsFor(info.project.name).details;
    const r = stored(reader.code, DETAIL_REQUESTS.completed.title);
    await signInStudent(page, reader.code);
    await page.goto(`/requests/${r.requestNumber}`);
    await settle(page);
    await expect(main(page).getByRole("region", { name: "Progress" })).toContainText(
      "completed this request",
    );
    await expect(main(page).getByText("This request is completed")).toBeVisible();
    await expect(main(page).getByLabel("Your comment")).toHaveCount(0);
    await capture(page, "details-completed", info.project.name);
  });
});

test.describe("commenting", () => {
  test("a comment is checked, posted once, shown in the timeline and sent to the assignee", async ({
    page,
  }, info) => {
    const { commenter } = accountsFor(info.project.name).details;
    const title = "Printer queue stuck in lab 5";
    const before = stored(commenter.code, title);
    expect(before.assignee).not.toBeNull();
    await signInStudent(page, commenter.code);
    await page.goto(`/requests/${before.requestNumber}`);
    await settle(page);

    // Empty: the browser says so, and nothing is sent.
    const field = main(page).getByLabel("Your comment");
    await main(page).getByRole("button", { name: "Post comment" }).click();
    await expect(field).toBeFocused();
    await expect(field).toHaveAccessibleDescription(/Write a comment before posting it/);
    await capture(page, "comment-error", info.project.name);

    const words = `The printer in lab 5 still shows 12 jobs waiting (${info.project.name}).`;
    await field.fill(words);
    await expect(main(page).getByText(`${[...words].length} of 1,000 characters`)).toBeVisible();
    // A double click posts once.
    await main(page).getByRole("button", { name: "Post comment" }).dblclick();
    await expect(main(page).getByRole("group").filter({ hasText: "Comment posted" })).toBeFocused();
    // The flag leaves the address; the hash still points at the new comment.
    await expect(page).toHaveURL(new RegExp(`/requests/${before.requestNumber}#event-c\\d+$`));
    await expect(timeline(page)).toContainText(words);
    await expect(main(page).getByLabel("Your comment")).toHaveValue("");

    await expect
      .poll(() => stored(commenter.code, title).comments)
      .toEqual([{ content: words, byStudent: true }]);
    expect(stored(commenter.code, title).notifiedOthers).toBe(before.notifiedOthers + 1);
    await expectAccessibleAndFitting(page);
    await capture(page, "comment-posted", info.project.name);
  });

  test("on a request nobody is assigned to yet, the comment is kept and nobody is notified", async ({
    page,
  }, info) => {
    const { commenter } = accountsFor(info.project.name).details;
    const title = "New ID card after a name change";
    const before = stored(commenter.code, title);
    expect(before.assignee).toBeNull();
    await signInStudent(page, commenter.code);
    await page.goto(`/requests/${before.requestNumber}`);
    await main(page).getByLabel("Your comment").fill("My new name is on the attached form.");
    await main(page).getByRole("button", { name: "Post comment" }).click();
    await expect(main(page).getByRole("group").filter({ hasText: "Comment posted" })).toBeVisible();
    await expect(main(page).getByRole("region", { name: "Progress" })).toContainText("Waiting for");
    expect(stored(commenter.code, title).comments).toHaveLength(1);
    expect(stored(commenter.code, title).notifiedOthers).toBe(0);
  });
});

test.describe("who can open a request", () => {
  test("another student's request, a made-up number and a malformed one all look not found", async ({
    page,
  }, info) => {
    const { reader, owner } = accountsFor(info.project.name).details;
    const theirs = stored(owner.code, OWNER_REQUEST_TITLE);
    await signInStudent(page, reader.code);
    for (const address of [
      `/requests/${theirs.requestNumber}`,
      "/requests/REQ-2026-999999",
      "/requests/not-a-number",
    ]) {
      expect((await page.goto(address))!.status(), address).toBe(404);
      await expect(page.getByText(OWNER_REQUEST_TITLE)).toHaveCount(0);
    }
    await expect(page.getByLabel("Your comment")).toHaveCount(0);
  });

  test("signed-out visitors are sent to sign in, then brought back to the request", async ({
    page,
  }, info) => {
    const { reader } = accountsFor(info.project.name).details;
    const r = stored(reader.code, DETAIL_REQUESTS.completed.title);
    await page.goto(`/requests/${r.requestNumber}`);
    await expect(page).toHaveURL(
      `/login?next=${encodeURIComponent(`/requests/${r.requestNumber}`)}`,
    );
    const panel = page.getByRole("tabpanel");
    await panel.getByLabel("Student code", { exact: true }).fill(reader.code);
    await panel.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD!);
    await panel.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(`/requests/${r.requestNumber}`, { timeout: 20_000 });
  });

  test("staff of another department get not found; an admin may open it (B7)", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name);
    const r = stored(a.details.reader.code, DETAIL_REQUESTS.inProgress.title);
    // Works Desk's staff member: a department that has nothing to do with this request.
    await signInAs(page, "Staff and admin", a.queue.worker.username);
    await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
    expect((await page.goto(`/requests/${r.requestNumber}`))!.status()).toBe(404);
    await expect(page.getByText(r.title)).toHaveCount(0);

    // Design §7: an admin sees every request.
    await page.context().clearCookies();
    await signInAs(page, "Staff and admin", a.admin.username);
    await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
    expect((await page.goto(`/requests/${r.requestNumber}`))!.status()).toBe(200);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(r.title);
  });
});
