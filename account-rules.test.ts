import { describe, expect, test } from "vitest";

import { accountActions, type AccountFacts } from "@/lib/authz/account-rules";
import {
  checkTemporaryPassword,
  normalizeEmployeeId,
  normalizeUsername,
  validateNewAccount,
  validateRoleChange,
} from "@/features/users/account-input";

const admin = { id: "a1", role: "ADMIN" as const, departmentId: null };
const facts = (over: Partial<AccountFacts> = {}): AccountFacts => ({
  id: "u1",
  role: "STAFF",
  isActive: true,
  isLastActiveAdmin: false,
  ...over,
});

describe("what an admin may do to an account (design §6.7)", () => {
  test("a staff member: reset, deactivate, make admin, clear lockout", () => {
    expect(accountActions(admin, facts())).toEqual({
      resetPassword: true,
      deactivate: true,
      activate: false,
      changeRole: true,
      clearLockout: true,
    });
  });

  test("an inactive account can be activated, not deactivated", () => {
    const a = accountActions(admin, facts({ isActive: false }));
    expect(a.activate).toBe(true);
    expect(a.deactivate).toBe(false);
  });

  test("a student's role never changes", () => {
    expect(accountActions(admin, facts({ role: "STUDENT" })).changeRole).toBe(false);
    expect(accountActions(admin, facts({ role: "STUDENT" })).resetPassword).toBe(true);
  });

  test("an admin acts on others only: their own password is changed on Change password", () => {
    expect(accountActions(admin, facts({ id: admin.id, role: "ADMIN" }))).toEqual({
      resetPassword: false,
      deactivate: false,
      activate: false,
      changeRole: false,
      clearLockout: false,
    });
  });

  test("the last active admin can't be deactivated or made staff", () => {
    const a = accountActions(admin, facts({ role: "ADMIN", isLastActiveAdmin: true }));
    expect(a.deactivate).toBe(false);
    expect(a.changeRole).toBe(false);
    expect(a.resetPassword).toBe(true);
  });

  test("staff and students may do nothing", () => {
    for (const role of ["STAFF", "STUDENT"] as const) {
      expect(Object.values(accountActions({ id: "x", role, departmentId: 1 }, facts()))).toEqual([
        false,
        false,
        false,
        false,
        false,
      ]);
    }
  });
});

describe("new account input", () => {
  const good = {
    role: "STAFF",
    username: "  Mona.Adel ",
    fullName: "  Mona   Adel ",
    employeeId: " emp-501 ",
    departmentId: "3",
    password: "Lantern-Harbour-42",
  };

  test("is normalized: usernames lower-case, employee IDs upper-case, names single-spaced", () => {
    expect(validateNewAccount(good)).toEqual({
      ok: true,
      value: {
        role: "STAFF",
        username: "mona.adel",
        fullName: "Mona Adel",
        employeeId: "EMP-501",
        departmentId: 3,
        password: "Lantern-Harbour-42",
      },
    });
  });

  test("an admin has no department or employee ID, whatever was sent", () => {
    const r = validateNewAccount({ ...good, role: "ADMIN" });
    expect(r.ok && r.value).toMatchObject({ role: "ADMIN", departmentId: null, employeeId: null });
  });

  test("names every field that's wrong", () => {
    const r = validateNewAccount({
      role: "STUDENT",
      username: "x",
      fullName: " ",
      employeeId: "?",
      departmentId: "none",
      password: "password",
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && Object.keys(r.fieldErrors).toSorted()).toEqual(
      ["fullName", "password", "role", "username"].toSorted(),
    );
  });

  test("a staff member needs a department and an employee ID", () => {
    const r = validateNewAccount({ ...good, employeeId: "", departmentId: "" });
    expect(!r.ok && r.fieldErrors).toMatchObject({
      employeeId: expect.any(String),
      departmentId: expect.any(String),
    });
  });

  test("usernames: 3 to 32 of a-z, 0-9, dot, underscore, hyphen", () => {
    expect(normalizeUsername(" Ab ")).toBeNull();
    expect(normalizeUsername("ab.c_d-1")).toBe("ab.c_d-1");
    expect(normalizeUsername("has space")).toBeNull();
    expect(normalizeUsername("x".repeat(33))).toBeNull();
    expect(normalizeUsername("مدير")).toBeNull();
  });

  test("employee IDs: 2 to 32 letters, digits, dot, underscore or hyphen", () => {
    expect(normalizeEmployeeId("e")).toBeNull();
    expect(normalizeEmployeeId("emp.a-1")).toBe("EMP.A-1");
    expect(normalizeEmployeeId("-lead")).toBeNull();
  });

  test("the temporary password follows the password rules, and isn't the username", () => {
    const r = validateNewAccount({ ...good, password: "mona.adel" });
    // Said to the admin who sets it, about the other person's username.
    expect(!r.ok && r.fieldErrors.password).toBe(
      "Don’t use their username or student code as the password.",
    );
    expect(checkTemporaryPassword("E2E.Someone", "e2e.someone")).toBe(
      "Don’t use their username or student code as the password.",
    );
    const common = validateNewAccount({ ...good, password: "iloveyou" });
    expect(!common.ok && common.fieldErrors.password).toMatch(/too common/);
  });
});

describe("role change input", () => {
  test("to admin needs nothing else", () => {
    expect(validateRoleChange({ role: "ADMIN" })).toEqual({
      ok: true,
      value: { role: "ADMIN", departmentId: null, employeeId: null },
    });
  });

  test("to staff needs a department and an employee ID", () => {
    expect(validateRoleChange({ role: "STAFF", departmentId: "2", employeeId: "e-9" })).toEqual({
      ok: true,
      value: { role: "STAFF", departmentId: 2, employeeId: "E-9" },
    });
    const r = validateRoleChange({ role: "STAFF" });
    expect(!r.ok && Object.keys(r.fieldErrors).toSorted()).toEqual(["departmentId", "employeeId"]);
  });

  test("student is never a role to change to", () => {
    expect(validateRoleChange({ role: "STUDENT" }).ok).toBe(false);
  });
});
