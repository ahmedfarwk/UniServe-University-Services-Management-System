import type { Browser, Page } from "@playwright/test";

import { accountsFor, e2ePassword } from "./accounts";
import { expect, test } from "./fixtures";
import {
  capture as captureIn,
  expectAccessibleAndFitting,
  formAlert,
  settle,
  signInAs,
} from "./helpers";

/**
 * Batch B2 end to end: changing a password, normal and mandatory, against the test database at
 * desktop, tablet and phone sizes. Set CAPTURE_SCREENSHOTS=1 to save screenshots.
 */
const capture = (page: Page, name: string, project: string) =>
  captureIn(page, "docs/screenshots/b2-change-password", name, project);

/** A new password unique to this run, which passes every rule. */
const newPassword = () => `${e2ePassword()}-renewed`;

async function fillChange(page: Page, current: string, next: string, confirm = next) {
  await page.getByLabel("Current password", { exact: true }).fill(current);
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Confirm new password", { exact: true }).fill(confirm);
}

const save = (page: Page) => page.getByRole("button", { name: "Change password" }).click();

const toast = (page: Page) =>
  page.getByRole("status").filter({ hasText: "Your password has been changed." });

/** A second, separate browser (its own cookies) for the same project's client address. */
async function otherBrowser(
  browser: Browser,
  info: { project: { use: { extraHTTPHeaders?: Record<string, string> } } },
) {
  const context = await browser.newContext({
    extraHTTPHeaders: info.project.use.extraHTTPHeaders,
    reducedMotion: "reduce",
  });
  return context.newPage();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.describe("change password page", () => {
  test("opens from the account menu, explains the rules and passes accessibility checks", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name).passwordChange;
    await signInAs(page, "Staff and admin", a.unchanged.username);
    await expect(page).toHaveURL(/\/queue$/);
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("link", { name: "Change password" }).click();
    await expect(page).toHaveURL(/\/change-password$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Change your password" }),
    ).toBeVisible();
    await expect(page.getByLabel("New password", { exact: true })).toHaveAccessibleDescription(
      /at least 8 characters.*common.*your username.*different from your current password/,
    );
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "change-password", info.project.name);
  });

  test("students reach it from the account menu too", async ({ page }, info) => {
    await signInAs(page, "Student", accountsFor(info.project.name).student.code);
    await page.getByRole("button", { name: /Account menu/ }).click();
    await page.getByRole("menuitem", { name: "Change password" }).click();
    await expect(page).toHaveURL(/\/change-password$/);
    await expect(page.getByLabel("New password", { exact: true })).toHaveAccessibleDescription(
      /your student code/,
    );
  });

  test("empty and mismatched fields are explained inline, with focus on the first", async ({
    page,
  }, info) => {
    await signInAs(
      page,
      "Staff and admin",
      accountsFor(info.project.name).passwordChange.unchanged.username,
    );
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/change-password");
    await settle(page);
    await save(page);
    await expect(formAlert(page).first()).toContainText("Check the 2 fields marked below.");
    await expect(page.getByLabel("Current password", { exact: true })).toBeFocused();
    await expect(page.getByText("Enter your current password.")).toBeVisible();
    await expect(page.getByText("Enter a new password.")).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "change-password-empty", info.project.name);

    await fillChange(page, e2ePassword(), newPassword(), `${newPassword()}x`);
    await save(page);
    await expect(page.getByLabel("Confirm new password", { exact: true })).toBeFocused();
    await expect(
      page.getByText("The passwords don’t match. Type the same new password twice."),
    ).toBeVisible();

    await fillChange(page, e2ePassword(), e2ePassword());
    await save(page);
    await expect(
      page.getByText("Choose a password that’s different from your current one."),
    ).toBeVisible();
  });

  test("a wrong current password or a common new one changes nothing", async ({
    page,
    browser,
  }, info) => {
    const a = accountsFor(info.project.name).passwordChange;
    await signInAs(page, "Staff and admin", a.unchanged.username);
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/change-password");
    await settle(page);

    await fillChange(page, "not-my-current-password", newPassword());
    await save(page);
    const current = page.getByLabel("Current password", { exact: true });
    await expect(page.getByText(/That isn’t your current password\./)).toBeVisible();
    await expect(current).toBeFocused();
    await expect(current).toHaveAttribute("aria-invalid", "true");
    await expect(current).toHaveValue("");
    await expectAccessibleAndFitting(page);
    await capture(page, "change-password-wrong-current", info.project.name);

    await fillChange(page, e2ePassword(), "password1");
    await save(page);
    await expect(page.getByText(/too common/)).toBeVisible();
    await expect(page.getByLabel("New password", { exact: true })).toBeFocused();
    // The current password was right, so it stays filled in; only the new one is retyped.
    await expect(page.getByLabel("Current password", { exact: true })).toHaveValue(e2ePassword());

    // The original password still signs in, from a separate browser.
    const other = await otherBrowser(browser, info);
    await signInAs(other, "Staff and admin", a.unchanged.username);
    await expect(other).toHaveURL(/\/queue$/);
    await other.context().close();
  });

  test("the password can be shown and hidden in each field", async ({ page }, info) => {
    await signInAs(
      page,
      "Staff and admin",
      accountsFor(info.project.name).passwordChange.unchanged.username,
    );
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/change-password");
    for (const name of ["current password", "new password", "confirmed new password"]) {
      await expect(page.getByRole("button", { name: `Show ${name}`, exact: true })).toBeVisible();
    }
    const field = page.getByLabel("New password", { exact: true });
    const toggle = page.getByRole("button", { name: "Show new password", exact: true });
    await field.fill("visible-check");
    await toggle.click();
    await expect(field).toHaveAttribute("type", "text");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("changing a password", () => {
  test("a student changes it: other devices are signed out and only the new password works", async ({
    page,
    browser,
  }, info) => {
    const s = accountsFor(info.project.name).passwordChange.student;
    const phone = await otherBrowser(browser, info);
    await signInAs(phone, "Student", s.code);
    await expect(phone).toHaveURL(/\/home$/);

    await signInAs(page, "Student", s.code);

    await expect(page).not.toHaveURL(/\/login/);

    await page.goto("/change-password");
    await settle(page);
    await fillChange(page, e2ePassword(), newPassword());
    await save(page);
    await expect(page).toHaveURL(/\/home$/); // the ?passwordChanged flag leaves the address
    await expect(toast(page)).toContainText(
      "Any other devices signed in to your account have been signed out.",
    );
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "change-password-done", info.project.name);
    await page.reload();
    await expect(page).toHaveURL(/\/home$/); // still signed in here, on a fresh session

    await phone.reload();
    await expect(phone).toHaveURL(/\/login\?next=%2Fhome$/);
    await signInAs(phone, "Student", s.code);
    await expect(formAlert(phone)).toContainText("Incorrect student code or password.");
    await signInAs(phone, "Student", s.code, newPassword());
    await expect(phone).toHaveURL(/\/home$/);
    await phone.context().close();
  });

  test("staff and admins change theirs and land back on their own page", async ({ page }, info) => {
    const a = accountsFor(info.project.name).passwordChange;
    for (const [username, home] of [
      [a.staff.username, "/queue"],
      [a.admin.username, "/admin"],
    ] as const) {
      await signInAs(page, "Staff and admin", username);
      await expect(page).not.toHaveURL(/\/login/);
      await page.goto("/change-password");
      await fillChange(page, e2ePassword(), newPassword());
      await save(page);
      await expect(page).toHaveURL(new RegExp(`${home}$`));
      await expect(toast(page)).toBeVisible();
      await page.context().clearCookies();
      await signInAs(page, "Staff and admin", username, newPassword());
      await expect(page).toHaveURL(new RegExp(`${home}$`));
      await page.context().clearCookies();
    }
  });

  test("a temporary password must be replaced before any other page opens", async ({
    page,
  }, info) => {
    const t = accountsFor(info.project.name).passwordChange.temporary;
    await signInAs(page, "Staff and admin", t.username);
    await expect(page).toHaveURL(/\/change-password$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Choose a new password" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Overview" })).toHaveCount(0);
    for (const path of ["/admin", "/home", "/"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/change-password$/);
    }
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "change-password-temporary", info.project.name);

    await fillChange(page, e2ePassword(), newPassword());
    await save(page);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(toast(page)).toBeVisible();
    await page.context().clearCookies();
    await signInAs(page, "Staff and admin", t.username, newPassword());
    await expect(page).toHaveURL(/\/admin$/); // no longer temporary
  });

  test("two browsers changing one password at the same moment: one wins, the other signs in again", async ({
    page,
    browser,
  }, info) => {
    const r = accountsFor(info.project.name).passwordChange.race;
    const second = await otherBrowser(browser, info);
    for (const p of [page, second]) {
      await signInAs(p, "Student", r.code);
      await expect(p).toHaveURL(/\/home$/);
      await p.goto("/change-password");
      await settle(p);
    }
    await fillChange(page, e2ePassword(), `${newPassword()}-first`);
    await fillChange(second, e2ePassword(), `${newPassword()}-second`);
    await Promise.all([save(page), save(second)]);

    const landed = async (p: Page) => {
      await expect(p).toHaveURL(/\/(home|login\?ended=sessionEnded)$/);
      return new URL(p.url()).pathname;
    };
    const outcomes = [await landed(page), await landed(second)];
    expect(outcomes.toSorted()).toEqual(["/home", "/login"]);
    const loser = outcomes[0] === "/login" ? page : second;
    const winnerPassword =
      outcomes[0] === "/home" ? `${newPassword()}-first` : `${newPassword()}-second`;
    await expect(loser.getByRole("main")).toContainText("Sign in again to continue.");
    await settle(loser);
    await capture(loser, "change-password-elsewhere", info.project.name);
    await signInAs(loser, "Student", r.code, winnerPassword);
    await expect(loser).toHaveURL(/\/home$/);
    await second.context().close();
  });

  test("five wrong current passwords end the session and pause sign-in from that device", async ({
    page,
  }, info) => {
    const g = accountsFor(info.project.name).passwordChange.guessed;
    await signInAs(page, "Staff and admin", g.username);
    await expect(page).toHaveURL(/\/queue$/);
    await page.goto("/change-password");
    await settle(page);
    for (let i = 0; i < 5; i += 1) {
      await fillChange(page, `wrong-guess-${i}-x`, newPassword());
      await save(page);
      // The answer clears the form; wait for it before the next try.
      await expect(page.getByLabel("Current password", { exact: true })).toHaveValue("");
      await expect(page.getByText(/That isn’t your current password\./)).toBeVisible();
    }
    await fillChange(page, e2ePassword(), newPassword());
    await save(page);
    await expect(page).toHaveURL(/\/login\?ended=tooManyWrongPasswords$/);
    await expect(page.getByRole("main")).toContainText(
      "You’ve been signed out to protect your account.",
    );
    await settle(page);
    await expectAccessibleAndFitting(page);
    await capture(page, "change-password-signed-out", info.project.name);
    await page.goto("/queue");
    await expect(page).toHaveURL(/\/login\?next=%2Fqueue$/);
    await signInAs(page, "Staff and admin", g.username);
    await expect(formAlert(page)).toContainText("Too many attempts.");
  });

  test("a signed-out visitor is sent to sign in, then back to the page", async ({ page }, info) => {
    await page.goto("/change-password");
    await expect(page).toHaveURL(/\/login\?next=%2Fchange-password$/);
    await page
      .getByRole("tabpanel")
      .getByLabel("Student code", { exact: true })
      .fill(accountsFor(info.project.name).student.code);
    await page.getByRole("tabpanel").getByLabel("Password", { exact: true }).fill(e2ePassword());
    await page.getByRole("tabpanel").getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/change-password$/);
  });
});
