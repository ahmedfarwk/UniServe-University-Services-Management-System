import type { Page } from "@playwright/test";

import { accountsFor, LISTED_NOTIFICATIONS, OTHER_NOTIFICATION } from "./accounts";
import { expect, test } from "./fixtures";
import {
  capture as captureIn,
  expectAccessibleAndFitting,
  readDbFacts,
  settle,
  signInAs,
} from "./helpers";

/**
 * Batch B5 end to end: the Notifications page, against the test database at desktop, tablet
 * and phone sizes. Every change the browser makes is checked in the database itself.
 * Set CAPTURE_SCREENSHOTS=1 to save screenshots.
 */
const capture = (page: Page, name: string, project: string) =>
  captureIn(page, "docs/screenshots/b5-notifications", name, project);

type Facts = {
  unread: number;
  notificationList: { id: number; message: string; isRead: boolean }[];
};
const dbFacts = (code: string) => readDbFacts<Facts>(code);

const main = (page: Page) => page.getByRole("main");
const items = (page: Page) => main(page).locator("li[id^='notification-']");
const unreadItems = (page: Page) => main(page).locator("li[data-unread]");
/** The unread count on the Notifications destination, in words for screen readers. */
const navCount = (page: Page) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /Notifications/ });

async function signInStudent(page: Page, code: string) {
  await signInAs(page, "Student", code);
  // Sign-in checks the password slowly on purpose, and the specs sign in side by side.
  await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
}

test.describe("notifications", () => {
  test("lists the student's own notifications, newest first, twenty to a page", async ({
    page,
  }, info) => {
    const { list } = accountsFor(info.project.name).notifications;
    const facts = dbFacts(list.code);
    expect(facts.notificationList).toHaveLength(LISTED_NOTIFICATIONS);
    await signInStudent(page, list.code);
    await expect(navCount(page).first()).toHaveAccessibleName(new RegExp(`${facts.unread} unread`));
    await page.goto("/notifications");
    await settle(page);

    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("Notifications");
    await expect(page.getByTestId("notification-status")).toHaveText(
      `${facts.unread} unread of ${LISTED_NOTIFICATIONS}.`,
    );
    await expect(items(page)).toHaveCount(20);
    const shown = await items(page).evaluateAll((li) => li.map((l) => l.id));
    expect(shown).toEqual(facts.notificationList.slice(0, 20).map((n) => `notification-${n.id}`));
    await expect(unreadItems(page)).toHaveCount(
      facts.notificationList.slice(0, 20).filter((n) => !n.isRead).length,
    );
    await expect(main(page).getByText(OTHER_NOTIFICATION)).toHaveCount(0);
    await expectAccessibleAndFitting(page);
    await capture(page, "notifications", info.project.name);

    await main(page).getByRole("link", { name: "Next page" }).click();
    await expect(page).toHaveURL("/notifications?page=2");
    await expect(items(page)).toHaveCount(LISTED_NOTIFICATIONS - 20);
    await expect(main(page).getByText("Page 2 of 2")).toBeVisible();
  });

  test("marking one as read updates it, the counts, and keeps the keyboard in place", async ({
    page,
  }, info) => {
    const { markOne } = accountsFor(info.project.name).notifications;
    const [newest] = dbFacts(markOne.code).notificationList;
    await signInStudent(page, markOne.code);
    await page.goto("/notifications");
    await settle(page);
    await expect(unreadItems(page)).toHaveCount(3);

    const item = main(page).locator(`#notification-${newest!.id}`);
    await item.getByRole("button", { name: /Mark as read/ }).click();
    await expect(item).not.toHaveAttribute("data-unread");
    await expect(item.getByRole("link")).toBeFocused();
    await expect(unreadItems(page)).toHaveCount(2);
    await expect(page.getByTestId("notification-status")).toHaveText("2 unread of 3.");
    await expect(navCount(page).first()).toHaveAccessibleName(/2 unread/);
    await expect
      .poll(() => dbFacts(markOne.code).notificationList.filter((n) => !n.isRead).length)
      .toBe(2);
    expect(dbFacts(markOne.code).notificationList[0]!.isRead).toBe(true);
    await capture(page, "notification-marked", info.project.name);
  });

  test("mark all as read clears every highlight and the count", async ({ page }, info) => {
    const { markAll } = accountsFor(info.project.name).notifications;
    await signInStudent(page, markAll.code);
    await page.goto("/notifications");
    await settle(page);
    await expect(unreadItems(page)).toHaveCount(3);
    await main(page).getByRole("button", { name: "Mark all as read" }).click();

    await expect(unreadItems(page)).toHaveCount(0);
    await expect(page.getByTestId("notification-status")).toBeFocused();
    await expect(page.getByTestId("notification-status")).toHaveText(
      "You’re all caught up: every notification is read.",
    );
    await expect(main(page).getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
    await expect(navCount(page).first()).toHaveAccessibleName("Notifications");
    await expect.poll(() => dbFacts(markAll.code).unread).toBe(0);
    await expectAccessibleAndFitting(page);
    await capture(page, "notifications-all-read", info.project.name);
  });

  test("opening a notification opens its request and marks it read; seeing a link does not", async ({
    page,
  }, info) => {
    const { open } = accountsFor(info.project.name).notifications;
    const [first] = dbFacts(open.code).notificationList;
    await signInStudent(page, open.code);
    // Home lists both notifications as links. Showing them, hovering or prefetching changes nothing.
    const link = main(page).getByRole("link", { name: `Unread: ${first!.message}` });
    await link.hover();
    await page.waitForTimeout(500);
    await page.reload();
    expect(dbFacts(open.code).unread).toBe(2);

    await page.goto("/notifications");
    await main(page)
      .getByRole("link", { name: `Unread: ${first!.message}` })
      .click();
    await expect(page).toHaveURL(/\/requests\/REQ-\d{4}-\d{6}$/);
    await settle(page);
    // Both were about this request, so both are read now, and the count agrees at once.
    await expect.poll(() => dbFacts(open.code).unread).toBe(0);
    await expect(navCount(page).first()).toHaveAccessibleName("Notifications");
  });

  test("with no notifications, the page says what will appear here", async ({ page }, info) => {
    const { empty } = accountsFor(info.project.name).notifications;
    await signInStudent(page, empty.code);
    await page.goto("/notifications");
    await settle(page);
    await expect(main(page).getByText("No notifications yet")).toBeVisible();
    await expect(main(page).getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
    await expectAccessibleAndFitting(page);
    await capture(page, "notifications-empty", info.project.name);
  });

  test("admins get not found, staff get their own (B6); signed-out visitors sign in", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name);
    await page.goto("/notifications?page=2");
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent("/notifications?page=2")}`);
    await signInAs(page, "Staff and admin", a.admin.username);
    await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
    expect((await page.goto("/notifications"))!.status()).toBe(404);

    // A staff member with none: the empty state sends them to their queue.
    await page.context().clearCookies();
    await signInAs(page, "Staff and admin", a.staff.username);
    await expect(page).toHaveURL(/\/queue$/, { timeout: 20_000 });
    expect((await page.goto("/notifications"))!.status()).toBe(200);
    const main = page.getByRole("main");
    await expect(main.getByText("No notifications yet")).toBeVisible();
    await expect(main.getByRole("link", { name: "Open your queue" })).toHaveAttribute(
      "href",
      "/queue",
    );
  });
});
