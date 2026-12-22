import type { Browser, Page, TestInfo } from "@playwright/test";

import { accountsFor } from "./accounts";
import { expect, test } from "./fixtures";
import {
  capture as captureIn,
  expectAccessibleAndFitting,
  formAlert,
  readUsersFacts,
  settle,
  signInAs,
} from "./helpers";

/**
 * Batch B8 end to end: Users and the account page, at desktop, tablet and phone sizes. Each
 * account change has an account of its own (accounts.ts, users), and each test checks the
 * result in the database itself (users-facts.ts), not only on the page. The person on the
 * other end of a change signs in from a browser of their own, to see their session end.
 * CAPTURE_SCREENSHOTS=1 saves screenshots.
 */
const capture = (page: Page, name: string, project: string) =>
  captureIn(page, "docs/screenshots/b8-users", name, project);

type Account = {
  role: "STUDENT" | "STAFF" | "ADMIN";
  isActive: boolean;
  mustChangePassword: boolean;
  employeeId: string | null;
  department: string | null;
  sessions: number;
};
type UsersFacts = {
  accounts: Record<string, Account>;
  leaverRequest: {
    status: string;
    assignee: string | null;
    history: { kind: string; to: string | null }[];
  };
  audit: { action: string; target: string | null; detail: string | null }[];
};
const facts = (project: string) => readUsersFacts<UsersFacts>(project);

const main = (page: Page) => page.getByRole("main");
const rows = (page: Page) => main(page).locator("tbody tr[data-account]");
const dialog = (page: Page) => page.getByRole("alertdialog");
const temporary = (project: string) => `Copper-Harbour-${project}-58`;

/** Signs in from an address of this worker's own, so parallel sign-ins never meet the throttle. */
async function signInFrom(
  page: Page,
  tab: "Student" | "Staff and admin",
  id: string,
  password?: string,
  slot = 0,
) {
  const { parallelIndex, project } = test.info();
  const base = { desktop: 0, tablet: 60, mobile: 120 }[project.name] ?? 180;
  await page
    .context()
    .setExtraHTTPHeaders({ "x-forwarded-for": `203.0.113.${base + parallelIndex * 4 + slot + 1}` });
  await signInAs(page, tab, id, password);
}

async function signInAdmin(page: Page, project: string) {
  await signInFrom(page, "Staff and admin", accountsFor(project).admin.username);
  // Sign-in checks the password slowly on purpose, and the specs sign in side by side.
  await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
}

/** A second browser for the person on the other end of a change, signed in as them. */
async function otherBrowser(browser: Browser, info: TestInfo, username: string) {
  const context = await browser.newContext({ extraHTTPHeaders: info.project.use.extraHTTPHeaders });
  const page = await context.newPage();
  await signInFrom(page, "Staff and admin", username, undefined, 1);
  await expect(page).toHaveURL(/\/queue$/, { timeout: 20_000 });
  return { context, page };
}

/** Finds the account by username on Users and opens it. */
async function openAccount(page: Page, username: string, fullName: string) {
  await page.goto(`/admin/users?q=${encodeURIComponent(username)}`);
  await expect(rows(page)).toHaveCount(1);
  await rows(page).getByRole("link", { name: fullName }).click();
  await expect(page.getByRole("heading", { level: 1, name: fullName })).toBeVisible();
  await settle(page);
}

test.describe("Users", () => {
  test("lists accounts with their role, department and status, and finds one", async ({
    page,
  }, info) => {
    const project = info.project.name;
    const a = accountsFor(project);
    await signInAdmin(page, project);
    if (project === "desktop") {
      await page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Users" })
        .click();
    } else {
      await page.goto("/admin/users");
    }
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page.getByRole("heading", { level: 1, name: "Users" })).toBeVisible();
    // More accounts than a page holds: the count and the page links say so.
    await expect(main(page).getByTestId("result-count")).toHaveText(
      /^Showing 1–20 of \d+ accounts\.$/,
    );
    await expect(rows(page)).toHaveCount(20);
    await expect(main(page).getByRole("navigation", { name: /pages/i })).toBeVisible();
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "users-list", project);

    // A search by username finds exactly that account, with its role, desk and status.
    await page.getByLabel("Search").fill(a.users.reset.username);
    await page.getByRole("button", { name: "Show accounts" }).click();
    await expect(page).toHaveURL(new RegExp(`q=${a.users.reset.username.replace(/\./g, "\\.")}`));
    await expect(rows(page)).toHaveCount(1);
    const row = rows(page).first();
    await expect(row).toContainText(a.users.reset.name);
    await expect(row).toContainText("Staff member");
    await expect(row).toContainText(a.users.desk);
    await expect(row).toContainText("Active");

    // A deactivated account says so in words, not just colour. (An account no test reactivates.)
    await page.goto(`/admin/users?q=${a.inactiveStaff.username}&status=inactive`);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText("Deactivated");

    // The role filter: this project's admin is an admin, and not a staff member.
    await page.goto(`/admin/users?q=${a.admin.username}&role=ADMIN`);
    await expect(rows(page)).toHaveCount(1);
    await page.goto(`/admin/users?q=${a.admin.username}&role=STAFF`);
    await expect(main(page).getByText("No accounts match")).toBeVisible();
    await expect(main(page).getByRole("link", { name: "Clear the filters" })).toBeVisible();
    await expectAccessibleAndFitting(page);
  });

  test("students and staff can't open Users or an account", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    await signInFrom(page, "Staff and admin", a.staff.username);
    await expect(page).toHaveURL(/\/queue$/, { timeout: 20_000 });
    for (const path of ["/admin/users", "/admin/users?create=1", "/admin/users/anything"]) {
      expect((await page.goto(path))!.status()).toBe(404);
    }
    await page.context().clearCookies();
    await signInFrom(page, "Student", a.student.code);
    await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
    expect((await page.goto("/admin/users"))!.status()).toBe(404);
  });

  test("an admin's own account offers only changing their own password", async ({ page }, info) => {
    const project = info.project.name;
    const a = accountsFor(project);
    await signInAdmin(page, project);
    await openAccount(page, a.admin.username, a.admin.name);
    await expect(main(page).getByText("This is your own account.")).toBeVisible();
    await expect(main(page).getByRole("link", { name: "Change your password" })).toBeVisible();
    for (const name of ["Deactivate account", "Make staff member", "Reset password"]) {
      await expect(main(page).getByRole("button", { name })).toHaveCount(0);
    }
    await expectAccessibleAndFitting(page);
  });
});

test.describe("creating an account", () => {
  test("refuses a taken username, keeps what was typed, then makes the account", async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(120_000);
    const project = info.project.name;
    const u = accountsFor(project).users;
    await signInAdmin(page, project);
    await page.goto("/admin/users");
    await main(page).getByRole("link", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/admin\/users\?create=1#create$/);
    const form = main(page).locator("#create");
    // Focus follows the admin to the form they opened.
    await expect(
      form.getByRole("heading", { name: "Create a staff or admin account" }),
    ).toBeFocused();

    // Nothing filled in: every missing field is named, and the first takes focus.
    await form.getByRole("button", { name: "Create account" }).click();
    await expect(formAlert(page)).toContainText("Check the highlighted fields");
    await expect(form.getByLabel("Full name", { exact: true })).toBeFocused();
    await expect(form.getByLabel("Full name", { exact: true })).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    // A taken username: refused, and the form keeps what was typed (but not the password).
    await form.getByLabel("Full name", { exact: true }).fill(u.created.name);
    await form.getByLabel("Username", { exact: true }).fill(u.reset.username);
    await form.getByLabel("Department", { exact: true }).selectOption({ label: u.desk });
    await form.getByLabel("Employee ID", { exact: true }).fill(u.created.employeeId);
    await form.getByLabel("Temporary password", { exact: true }).fill(temporary(project));
    await form.getByRole("button", { name: "Create account" }).click();
    await expect(formAlert(page)).toContainText("This username is taken");
    await expect(form.getByLabel("Username", { exact: true })).toBeFocused();
    await expect(form.getByLabel("Full name", { exact: true })).toHaveValue(u.created.name);
    await expect(form.getByLabel("Employee ID", { exact: true })).toHaveValue(u.created.employeeId);
    await expect(form.getByLabel("Temporary password", { exact: true })).toHaveValue("");
    await expect(form).toContainText("Type the temporary password again.");
    await expectAccessibleAndFitting(page);
    await capture(page, "create-account-errors", project);

    await form.getByLabel("Username", { exact: true }).fill(u.created.username.toUpperCase());
    await form.getByLabel("Temporary password", { exact: true }).fill(temporary(project));
    await form.getByRole("button", { name: "Create account" }).click();
    await expect(main(page).getByRole("status").getByText("Account created")).toBeVisible({
      timeout: 20_000,
    });
    // The one-time flag leaves the address once its message has shown.
    await expect(page).toHaveURL(/\/admin\/users\/[^?]+$/);
    await expect(page.getByRole("heading", { level: 1, name: u.created.name })).toBeVisible();
    await expect(main(page)).toContainText("Temporary password");
    await expectAccessibleAndFitting(page);
    await capture(page, "account-created", project);

    const created = facts(project).accounts[u.created.username];
    expect(created).toMatchObject({
      role: "STAFF",
      isActive: true,
      mustChangePassword: true,
      employeeId: u.created.employeeId,
      department: u.desk,
    });
    expect(facts(project).audit).toContainEqual({
      action: "ACCOUNT_CREATED",
      target: u.created.username,
      detail: `STAFF ${u.created.username}`,
    });

    // They sign in with the temporary password and must choose their own first.
    const context = await browser.newContext({
      extraHTTPHeaders: info.project.use.extraHTTPHeaders,
    });
    const theirs = await context.newPage();
    await signInFrom(theirs, "Staff and admin", u.created.username, temporary(project), 2);
    await expect(theirs).toHaveURL(/\/change-password$/, { timeout: 20_000 });
    await context.close();
  });
});

test.describe("changing an account", () => {
  test("a password reset ends their sessions and makes them choose a new password", async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(120_000);
    const project = info.project.name;
    const u = accountsFor(project).users;
    const them = await otherBrowser(browser, info, u.reset.username);
    await signInAdmin(page, project);
    await openAccount(page, u.reset.username, u.reset.name);
    await expectAccessibleAndFitting(page);
    await capture(page, "account", project);

    await main(page).getByRole("button", { name: "Reset password" }).click();
    await expect(dialog(page)).toContainText("Every session they have open ends now.");
    // Focus starts on the question, above the field, as in every confirmation.
    await expect(
      dialog(page).getByRole("heading", { name: /Set a temporary password/ }),
    ).toBeFocused();
    // The password rules hold for a temporary password too: their username is refused.
    await dialog(page).getByLabel("Temporary password", { exact: true }).fill(u.reset.username);
    await dialog(page).getByRole("button", { name: "Reset password" }).click();
    await expect(dialog(page).getByLabel("Temporary password", { exact: true })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(dialog(page).getByLabel("Temporary password", { exact: true })).toBeFocused();
    await expect(dialog(page)).toContainText("Don’t use their username or student code");
    expect(facts(project).accounts[u.reset.username]!.mustChangePassword).toBe(false);
    await expectAccessibleAndFitting(page);
    await capture(page, "reset-password-dialog", project);

    await dialog(page).getByLabel("Temporary password", { exact: true }).fill(temporary(project));
    await dialog(page).getByRole("button", { name: "Reset password" }).click();
    await expect(main(page).getByText("Password reset", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(dialog(page)).toHaveCount(0);
    expect(facts(project).accounts[u.reset.username]).toMatchObject({
      mustChangePassword: true,
      sessions: 0,
    });
    expect(facts(project).audit).toContainEqual(
      expect.objectContaining({ action: "PASSWORD_RESET", target: u.reset.username }),
    );

    // Their open page is signed out; the temporary password leads to Change password.
    await them.page.reload();
    await expect(them.page).toHaveURL(/\/login\?next=%2Fqueue$/);
    await signInFrom(them.page, "Staff and admin", u.reset.username, temporary(project), 1);
    await expect(them.page).toHaveURL(/\/change-password$/, { timeout: 20_000 });
    await them.context.close();
  });

  test("deactivating says what happens to their open request, then signs them out", async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(120_000);
    const project = info.project.name;
    const u = accountsFor(project).users;
    const them = await otherBrowser(browser, info, u.leaver.username);
    await signInAdmin(page, project);
    await openAccount(page, u.leaver.username, u.leaver.name);

    // Cancelling changes nothing.
    await main(page).getByRole("button", { name: "Deactivate account" }).click();
    await expect(dialog(page)).toContainText(
      `Their 1 open request goes back to ${u.desk}’s queue, unassigned`,
    );
    await expectAccessibleAndFitting(page);
    await capture(page, "deactivate-dialog", project);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: "Deactivate account" })).toBeFocused();
    expect(facts(project).accounts[u.leaver.username]!.isActive).toBe(true);

    await main(page).getByRole("button", { name: "Deactivate account" }).click();
    await dialog(page).getByRole("button", { name: "Deactivate account" }).click();
    await expect(main(page).getByText("Account deactivated", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(main(page)).toContainText("Deactivated");
    await expect(main(page).getByRole("button", { name: "Activate account" })).toBeVisible();

    const after = facts(project);
    expect(after.accounts[u.leaver.username]).toMatchObject({ isActive: false, sessions: 0 });
    expect(after.leaverRequest.assignee).toBeNull();
    expect(after.leaverRequest.history.at(-1)).toEqual({ kind: "UNASSIGNED", to: null });
    expect(after.audit).toContainEqual(
      expect.objectContaining({ action: "USER_DEACTIVATED", target: u.leaver.username }),
    );

    await them.page.reload();
    await expect(them.page).toHaveURL(/\/login\?next=%2Fqueue$/);
    await signInFrom(them.page, "Staff and admin", u.leaver.username, undefined, 1);
    await expect(formAlert(them.page)).toContainText("Incorrect username or password.", {
      timeout: 20_000,
    });
    await them.context.close();
  });

  test("activating a deactivated account lets them sign in again", async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(120_000);
    const project = info.project.name;
    const u = accountsFor(project).users;
    await signInAdmin(page, project);
    await openAccount(page, u.back.username, u.back.name);
    await expect(main(page)).toContainText("Deactivated");
    await main(page).getByRole("button", { name: "Activate account" }).click();
    await dialog(page).getByRole("button", { name: "Activate account" }).click();
    await expect(main(page).getByText("Account activated", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    expect(facts(project).accounts[u.back.username]!.isActive).toBe(true);

    const them = await otherBrowser(browser, info, u.back.username);
    await them.context.close();
  });

  test("clearing a lockout lets them sign in at once", async ({ page, browser }, info) => {
    test.setTimeout(150_000);
    const project = info.project.name;
    const u = accountsFor(project).users;
    const context = await browser.newContext({
      extraHTTPHeaders: info.project.use.extraHTTPHeaders,
    });
    const theirs = await context.newPage();
    for (let i = 1; i <= 5; i++) {
      await signInFrom(theirs, "Staff and admin", u.locked.username, `wrong-${i}-password`, 3);
      await expect(formAlert(theirs)).toContainText("Incorrect username or password.", {
        timeout: 20_000,
      });
    }
    await signInFrom(theirs, "Staff and admin", u.locked.username, undefined, 3);
    await expect(formAlert(theirs)).toContainText("Too many attempts", { timeout: 20_000 });

    await signInAdmin(page, project);
    await openAccount(page, u.locked.username, u.locked.name);
    await expect(main(page)).toContainText("Sign-in locked until");
    await main(page).getByRole("button", { name: "Clear sign-in lockout" }).click();
    await dialog(page).getByRole("button", { name: "Clear lockout" }).click();
    await expect(main(page).getByText("Sign-in lockout cleared", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(main(page)).not.toContainText("Sign-in locked until");
    expect(facts(project).audit).toContainEqual(
      expect.objectContaining({ action: "LOCKOUT_CLEARED", target: u.locked.username }),
    );

    await signInFrom(theirs, "Staff and admin", u.locked.username, undefined, 3);
    await expect(theirs).toHaveURL(/\/queue$/, { timeout: 20_000 });
    await context.close();
  });

  test("a staff member made an admin and back needs a department and employee ID", async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    const project = info.project.name;
    const u = accountsFor(project).users;
    await signInAdmin(page, project);
    await openAccount(page, u.promote.username, u.promote.name);

    await main(page).getByRole("button", { name: "Make admin" }).click();
    await dialog(page).getByRole("button", { name: "Make admin" }).click();
    await expect(main(page).getByText("Role changed to admin", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    expect(facts(project).accounts[u.promote.username]).toMatchObject({
      role: "ADMIN",
      department: null,
      employeeId: null,
    });

    // Back to staff: the department and employee ID are required, and checked in the dialog.
    await main(page).getByRole("button", { name: "Make staff member" }).click();
    await dialog(page).getByRole("button", { name: "Make staff member" }).click();
    await expect(dialog(page).getByLabel("Department", { exact: true })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(dialog(page).getByLabel("Department", { exact: true })).toBeFocused();
    // The summary lists the problems in the order of the fields, as focus meets them.
    await expect(dialog(page).locator("[data-form-alert] li")).toHaveText([
      /^Department: /,
      /^Employee ID: /,
    ]);
    await expect(dialog(page).getByLabel("Employee ID", { exact: true })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expectAccessibleAndFitting(page);
    await capture(page, "role-dialog-errors", project);
    // Cancelled and opened again, the dialog starts afresh, without the old errors.
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await main(page).getByRole("button", { name: "Make staff member" }).click();
    await expect(dialog(page).getByLabel("Department", { exact: true })).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(dialog(page).locator("[data-form-alert]")).toHaveCount(0);
    await dialog(page).getByLabel("Department", { exact: true }).selectOption({ label: u.desk });
    await dialog(page).getByLabel("Employee ID", { exact: true }).fill(`emp-ret-${project}`);
    await dialog(page).getByRole("button", { name: "Make staff member" }).click();
    await expect(main(page).getByText("Role changed to staff member", { exact: true })).toBeVisible(
      { timeout: 20_000 },
    );
    expect(facts(project).accounts[u.promote.username]).toMatchObject({
      role: "STAFF",
      department: u.desk,
      employeeId: `EMP-RET-${project.toUpperCase()}`,
    });
    expect(
      facts(project).audit.filter(
        (e) => e.action === "ROLE_CHANGED" && e.target === u.promote.username,
      ),
    ).toHaveLength(2);
  });
});
