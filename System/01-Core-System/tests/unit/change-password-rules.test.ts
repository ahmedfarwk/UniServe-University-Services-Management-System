import { describe, expect, test } from "vitest";

import { validatePasswordChange } from "@/lib/auth/change-password";

const ok = {
  currentPassword: "lantern-orbit-figs",
  newPassword: "copper-meadow-violin",
  confirmPassword: "copper-meadow-violin",
};

describe("password change field rules", () => {
  test("a different, strong new password typed twice passes", () => {
    expect(validatePasswordChange(ok, "20231001")).toEqual({});
  });

  test("every field is required", () => {
    expect(
      validatePasswordChange({ currentPassword: "", newPassword: "", confirmPassword: "" }, "x1"),
    ).toEqual({
      currentPassword: "Enter your current password.",
      newPassword: "Enter a new password.",
    });
    expect(validatePasswordChange({ ...ok, confirmPassword: "" }, "x1")).toEqual({
      confirmPassword: "Enter the new password again.",
    });
  });

  test("the new password follows the registration rules", () => {
    const weak = (newPassword: string, identifier = "20231001") =>
      validatePasswordChange({ ...ok, newPassword, confirmPassword: newPassword }, identifier)
        .newPassword;
    expect(weak("short1")).toBe("Use at least 8 characters.");
    expect(weak("password1")).toMatch(/too common/);
    expect(weak("20231001")).toMatch(/student code or username/);
    expect(weak("affairs.staff", "affairs.staff")).toMatch(/student code or username/);
  });

  test("the new password must differ from the current one, look-alike characters included", () => {
    const same = validatePasswordChange(
      { ...ok, newPassword: ok.currentPassword, confirmPassword: ok.currentPassword },
      "x1",
    );
    expect(same.newPassword).toBe("Choose a password that’s different from your current one.");
    const fullWidth = "ｌａｎｔｅｒｎ-ｏｒｂｉｔ-ｆｉｇｓ";
    expect(
      validatePasswordChange({ ...ok, newPassword: fullWidth, confirmPassword: fullWidth }, "x1")
        .newPassword,
    ).toBe("Choose a password that’s different from your current one.");
  });

  test("the confirmation must match, and is only checked once the new password is acceptable", () => {
    expect(validatePasswordChange({ ...ok, confirmPassword: "copper-meadow-viola" }, "x1")).toEqual(
      { confirmPassword: "The passwords don’t match. Type the same new password twice." },
    );
    expect(
      validatePasswordChange({ ...ok, newPassword: "short1", confirmPassword: "other" }, "x1"),
    ).toEqual({ newPassword: "Use at least 8 characters." });
  });
});
