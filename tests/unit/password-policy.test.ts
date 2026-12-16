import { describe, expect, test } from "vitest";

import { checkNewPassword, isCommonPassword } from "@/lib/auth/password-policy";

describe("new password policy (SFR-19)", () => {
  test("accepts a long, uncommon password", () => {
    expect(checkNewPassword("lantern-orbit-figs", { identifier: "20231003" })).toBeNull();
  });

  test("needs 8 to 128 characters", () => {
    expect(checkNewPassword("Ab3$xyz", { identifier: "x" })).toMatch(/at least 8 characters/);
    expect(checkNewPassword("a".repeat(129), { identifier: "x" })).toMatch(
      /128 characters or fewer/,
    );
    expect(
      checkNewPassword("a".repeat(128).replace(/^a{8}/, "zq9!kv7m"), { identifier: "x" }),
    ).toBeNull();
  });

  test("rejects the 10,000 most common passwords, ignoring letter case", () => {
    expect(isCommonPassword("password")).toBe(true);
    expect(isCommonPassword("PassWord")).toBe(true);
    expect(isCommonPassword("qwerty123")).toBe(true);
    expect(checkNewPassword("12345678", { identifier: "x" })).toMatch(/too common/);
    expect(isCommonPassword("lantern-orbit-figs")).toBe(false);
  });

  test("rejects a password equal to the student code or username, ignoring case", () => {
    expect(checkNewPassword("20231003", { identifier: "20231003" })).toMatch(
      /student code or username/,
    );
    expect(checkNewPassword("Hossam.Nabil", { identifier: "hossam.nabil" })).toMatch(
      /student code or username/,
    );
  });

  test("counts characters, not UTF-16 units, so emoji passwords are measured fairly", () => {
    expect(checkNewPassword("🔑🔑🔑🔑🔑🔑🔑", { identifier: "x" })).toMatch(/at least 8/);
    expect(checkNewPassword("🔑🔑🔑🔑🔑🔑🔑🔑", { identifier: "x" })).toBeNull();
  });

  test("checks the same normalized text that gets hashed, so full-width look-alikes are caught", () => {
    expect(checkNewPassword("ｐａｓｓｗｏｒｄ１", { identifier: "x" })).toMatch(/too common/);
    expect(checkNewPassword("２０２３１００３", { identifier: "20231003" })).toMatch(
      /student code/,
    );
  });
});
