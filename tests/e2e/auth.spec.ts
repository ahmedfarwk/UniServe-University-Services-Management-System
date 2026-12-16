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
 * Batch B1 end to end: the real login and registration pages against the test database,
 * at desktop, tablet and phone sizes. Set CAPTURE_SCREENSHOTS=1 to save screenshots.
 */
const capture = (page: Parameters<typeof captureIn>[0], name: string, project: string) =>
  captureIn(page, "docs/screenshots/b1-login-registration", name, project);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.describe("login page", () => {
  test("is accessible on both tabs and fits the viewport", async ({ page }, info) => {
    await page.goto("/login");
    await settle(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in to UniServe" }),
    ).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "login", info.project.name);

    await page.getByRole("tab", { name: "Staff and admin" }).click();
    await expect(page).toHaveURL(/\?as=staff$/);
    await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "login-staff", info.project.name);
  });

  test("empty fields are explained inline and the first one takes focus", async ({
    page,
  }, info) => {
    await page.goto("/login");
    await settle(page);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(formAlert(page).first()).toContainText("Check the 2 fields marked below.");
    await expect(page.getByLabel("Student code", { exact: true })).toBeFocused();
    await expect(page.getByLabel("Student code", { exact: true })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByText("Enter your student code.")).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "login-empty", info.project.name);
  });

  test("after empty submits, a wrong password still shows the sign-in error", async ({
    page,
  }, info) => {
    await page.goto("/login");
    await settle(page);
    const submit = page.getByRole("button", { name: "Sign in" });
    await submit.click();
    await submit.click();
    await page
      .getByLabel("Student code", { exact: true })
      .fill(accountsFor(info.project.name).student.code);
    await page.getByLabel("Password", { exact: true }).fill("not-the-password");
    await submit.click();
    await expect(formAlert(page)).toContainText("Incorrect student code or password.");
    await expect(page.getByText("Enter your student code.")).toHaveCount(0);
  });

  test("a student signs in with the keyboard, then signs out", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    await page.goto("/login");
    await settle(page);
    await page.getByLabel("Student code", { exact: true }).fill(a.student.code.toLowerCase());
    await page.getByLabel("Password", { exact: true }).fill(e2ePassword());
    await page.getByLabel("Password", { exact: true }).press("Enter");
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      new RegExp(`^Good (morning|afternoon|evening), ${a.student.name.split(" ")[0]}$`),
    );

    await page.getByRole("button", { name: /Account menu/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login\?signedOut=1$/);
    await expect(page.getByRole("status")).toContainText("You’ve signed out.");
    await page.goto("/home");
    await expect(page).toHaveURL(/\/login\?next=%2Fhome$/);
  });

  test("staff and admins sign in with their username and land on their own page", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name);
    await signInAs(page, "Staff and admin", a.staff.username.toUpperCase());
    await expect(page).toHaveURL(/\/queue$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("queue");
    await page.context().clearCookies();

    await signInAs(page, "Staff and admin", a.admin.username);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  });

  test("a wrong password gets one message that doesn't say which part was wrong", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name);
    for (const [tab, id] of [
      ["Student", a.student.code],
      ["Staff and admin", a.staff.username],
      ["Staff and admin", a.admin.username],
      ["Staff and admin", a.inactiveStaff.username],
      ["Staff and admin", "no.such.person"],
      ["Student", a.inactiveCode],
    ] as const) {
      await signInAs(page, tab, id, "not-the-password");
      const alert = formAlert(page);
      await expect(alert).toContainText(
        tab === "Student"
          ? "Incorrect student code or password."
          : "Incorrect username or password.",
      );
      await expect(alert).toBeFocused();
      // The identifier stays; the password is cleared.
      await expect(
        page
          .getByRole("tabpanel")
          .getByLabel(tab === "Student" ? "Student code" : "Username", { exact: true }),
      ).toHaveValue(id);
      await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
    }
    await capture(page, "login-failed", info.project.name);
  });

  test("five failures pause sign-in for that username", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    for (let i = 0; i < 5; i += 1) {
      await signInAs(page, "Staff and admin", a.lockout.username, `wrong-${i}-password`);
      await expect(formAlert(page)).toContainText("Incorrect username or password.");
    }
    await signInAs(page, "Staff and admin", a.lockout.username);
    await expect(formAlert(page)).toContainText("Too many attempts. Try again in a few minutes.");
    await expect(page).toHaveURL(/\/login/);
  });

  test("the password can be shown and hidden", async ({ page }) => {
    await page.goto("/login");
    const password = page.getByLabel("Password", { exact: true });
    await password.fill("visible-check");
    const toggle = page.getByRole("button", { name: "Show password" });
    await expect(password).toHaveAttribute("type", "password");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(password).toHaveAttribute("type", "text");
    await toggle.click();
    await expect(password).toHaveAttribute("type", "password");
  });
});

test.describe("sessions and authorization", () => {
  test("the session cookie is HttpOnly and SameSite=Lax", async ({ page }, info) => {
    await signInAs(page, "Student", accountsFor(info.project.name).student.code);
    await expect(page).toHaveURL(/\/home$/);
    const cookie = (await page.context().cookies()).find((c) => c.name === "uniserve_session");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
    expect(cookie!.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test("signing out ends the session on the server, not just in the browser", async ({
    page,
    browser,
  }, info) => {
    await signInAs(page, "Staff and admin", accountsFor(info.project.name).admin.username);
    await expect(page).toHaveURL(/\/admin$/);
    const stolen = (await page.context().cookies()).find((c) => c.name === "uniserve_session")!;
    // On phones the sidebar is hidden; sign-out is in the menu sheet.
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).locator("visible=true").click();
    await expect(page).toHaveURL(/\/login\?signedOut=1$/);

    const other = await browser.newContext({ extraHTTPHeaders: info.project.use.extraHTTPHeaders });
    await other.addCookies([stolen]);
    const replay = await other.newPage();
    await replay.goto("/admin");
    await expect(replay).toHaveURL(/\/login\?next=%2Fadmin$/);
    await other.close();
  });

  test("each role can open only its own page", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    await signInAs(page, "Student", a.student.code);
    await expect(page).toHaveURL(/\/home$/);
    for (const path of ["/queue", "/admin"]) {
      expect((await page.goto(path))!.status()).toBe(404);
    }
    await page.context().clearCookies();

    await signInAs(page, "Staff and admin", a.staff.username);
    await expect(page).toHaveURL(/\/queue$/);
    for (const path of ["/home", "/admin"]) {
      expect((await page.goto(path))!.status()).toBe(404);
    }
    await page.context().clearCookies();

    await signInAs(page, "Staff and admin", a.admin.username);
    await expect(page).toHaveURL(/\/admin$/);
    for (const path of ["/home", "/queue"]) {
      expect((await page.goto(path))!.status()).toBe(404);
    }
  });

  test("a signed-out visitor is sent to sign-in and then back to the page they asked for", async ({
    page,
  }, info) => {
    await page.goto("/queue");
    await expect(page).toHaveURL(/\/login\?next=%2Fqueue$/);
    await page.getByRole("tab", { name: "Staff and admin" }).click();
    const panel = page.getByRole("tabpanel");
    await panel
      .getByLabel("Username", { exact: true })
      .fill(accountsFor(info.project.name).staff.username);
    await panel.getByLabel("Password", { exact: true }).fill(e2ePassword());
    await panel.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/queue$/);
  });

  test("an outside address in ?next= is ignored", async ({ page }, info) => {
    await page.goto("/login?next=https%3A%2F%2Fevil.example%2F");
    await page
      .getByLabel("Student code", { exact: true })
      .fill(accountsFor(info.project.name).student.code);
    await page.getByLabel("Password", { exact: true }).fill(e2ePassword());
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/home$/);
  });

  test("a temporary password opens only the change-password page", async ({ page }, info) => {
    await signInAs(page, "Staff and admin", accountsFor(info.project.name).temporary.username);
    await expect(page).toHaveURL(/\/change-password$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Choose a new password" }),
    ).toBeVisible();
    for (const path of ["/queue", "/", "/login"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/change-password$/);
    }
    await settle(page);
    await expectAccessibleAndFitting(page);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login\?signedOut=1$/);
  });

  test("signed-in pages pass accessibility checks for every role", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    for (const [tab, id, path] of [
      ["Student", a.student.code, "/home"],
      ["Staff and admin", a.staff.username, "/queue"],
      ["Staff and admin", a.admin.username, "/admin"],
    ] as const) {
      await signInAs(page, tab, id);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await settle(page);
      await expectAccessibleAndFitting(page);
      await page.context().clearCookies();
    }
  });
});

test.describe("registration page", () => {
  test("is accessible and fits the viewport", async ({ page }, info) => {
    await page.goto("/register");
    await settle(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Create your student account" }),
    ).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "register", info.project.name);
  });

  test("a new student registers, sees a welcome and is signed in under the university's name", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name);
    await page.goto("/register");
    await page
      .getByLabel("Student code", { exact: true })
      .fill(` ${a.freeCodes[0]!.toLowerCase()} `);
    await page.getByLabel("Password", { exact: true }).fill("lantern-orbit-figs");
    await page.getByLabel("Confirm password").fill("lantern-orbit-figs");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/home$/); // the ?welcome flag is removed from the address
    const firstName = a.freeName(1).split(" ")[0];
    await expect(page.getByRole("status")).toContainText(`Welcome to UniServe, ${firstName}.`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      new RegExp(`^Good (morning|afternoon|evening), ${firstName}$`),
    );
    await settle(page);
    await capture(page, "register-welcome", info.project.name);

    // The new account signs in with the code and password just chosen.
    await page.context().clearCookies();
    await signInAs(page, "Student", a.freeCodes[0]!, "lantern-orbit-figs");
    await expect(page).toHaveURL(/\/home$/);
  });

  test("unknown, inactive and already-registered codes all get the same message", async ({
    page,
  }, info) => {
    const a = accountsFor(info.project.name);
    for (const code of ["E2ENOSUCH99", a.inactiveCode, a.student.code]) {
      await page.goto("/register");
      await page.getByLabel("Student code", { exact: true }).fill(code);
      await page.getByLabel("Password", { exact: true }).fill("lantern-orbit-figs");
      await page.getByLabel("Confirm password").fill("lantern-orbit-figs");
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(formAlert(page)).toContainText("We couldn’t register this student code.");
      await expect(page.getByLabel("Student code", { exact: true })).toHaveValue(code);
    }
    await capture(page, "register-rejected", info.project.name);
  });

  test("field problems are explained per field, with a linked summary", async ({ page }, info) => {
    const a = accountsFor(info.project.name);
    await page.goto("/register");
    await settle(page);
    await page.getByLabel("Student code", { exact: true }).fill("ab");
    await page.getByLabel("Password", { exact: true }).fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    const summary = formAlert(page);
    await expect(summary).toContainText("Check the 2 fields marked below.");
    await expect(page.getByLabel("Student code", { exact: true })).toBeFocused();
    await expect(page.getByText("A student code has 4 to 20 letters or digits")).toBeVisible();
    await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
    await expectAccessibleAndFitting(page);
    await capture(page, "register-errors", info.project.name);

    // The common-password rule is checked on the server.
    await page.getByLabel("Student code", { exact: true }).fill(a.freeCodes[1]!);
    await page.getByLabel("Password", { exact: true }).fill("password1");
    await page.getByLabel("Confirm password").fill("password1");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("This password is too common and easy to guess.")).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();

    await page.getByLabel("Password", { exact: true }).fill("lantern-orbit-figs");
    await page.getByLabel("Confirm password").fill("lantern-orbit-fig");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("The passwords don’t match.")).toBeVisible();
  });

  test("two browsers registering one code at the same moment create one account", async ({
    browser,
  }, info) => {
    const code = accountsFor(info.project.name).freeCodes[2]!;
    const pages = await Promise.all(
      [0, 1].map(async () => {
        const context = await browser.newContext({
          extraHTTPHeaders: info.project.use.extraHTTPHeaders,
        });
        const p = await context.newPage();
        await p.goto("/register");
        await p.getByLabel("Student code", { exact: true }).fill(code);
        await p.getByLabel("Password", { exact: true }).fill("lantern-orbit-figs");
        await p.getByLabel("Confirm password").fill("lantern-orbit-figs");
        return p;
      }),
    );
    await Promise.all(pages.map((p) => p.getByRole("button", { name: "Create account" }).click()));
    const outcomes = await Promise.all(
      pages.map(async (p) => {
        await expect(
          formAlert(p).or(
            p.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)/ }),
          ),
        ).toBeVisible();
        return p.url().endsWith("/home") ? "registered" : "refused";
      }),
    );
    expect(outcomes.toSorted()).toEqual(["refused", "registered"]);
    await Promise.all(pages.map((p) => p.context().close()));
  });
});
