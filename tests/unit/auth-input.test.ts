import { describe, expect, test } from "vitest";

import { clientKeyFrom } from "@/lib/auth/client-key";
import { nextPathFor, normalizeIdentifier, safeNextPath } from "@/lib/auth/input";

describe("identifiers", () => {
  test("student codes are trimmed and upper-cased; usernames trimmed and lower-cased", () => {
    expect(normalizeIdentifier("student", "  20231001 ")).toBe("20231001");
    expect(normalizeIdentifier("student", "ab12cd")).toBe("AB12CD");
    expect(normalizeIdentifier("staff", "  Hossam.Nabil ")).toBe("hossam.nabil");
  });

  test("are cut to 64 characters before anything is stored", () => {
    expect(normalizeIdentifier("staff", "x".repeat(500))).toHaveLength(64);
  });
});

describe("where to go after sign-in", () => {
  test("only same-site paths are kept", () => {
    expect(safeNextPath("/requests/REQ-2026-000014")).toBe("/requests/REQ-2026-000014");
    expect(safeNextPath("/queue?view=mine")).toBe("/queue?view=mine");
    for (const bad of [
      "https://evil.example/",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "/login",
      "/register",
      "",
      undefined,
      "relative",
      "/%2F%2Fevil.example",
    ]) {
      expect(safeNextPath(bad)).toBeNull();
    }
  });
});

describe("client key", () => {
  const headers = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.2" });

  test("ignores forwarding headers by default (local use)", () => {
    expect(clientKeyFrom(headers, 0)).toBe("local");
  });

  test("behind N trusted proxies, takes the Nth address from the right", () => {
    expect(clientKeyFrom(headers, 1)).toBe("10.0.0.2");
    expect(clientKeyFrom(headers, 2)).toBe("203.0.113.9");
    expect(clientKeyFrom(headers, 3)).toBe("unknown");
  });
});

describe("where each role may be sent after sign-in", () => {
  test("only to pages that belong to that role", () => {
    expect(nextPathFor("STUDENT", "/requests/REQ-2026-000014")).toBe("/requests/REQ-2026-000014");
    expect(nextPathFor("STUDENT", "/home")).toBe("/home");
    expect(nextPathFor("STUDENT", "/admin")).toBeNull();
    expect(nextPathFor("STUDENT", "/queue?view=mine")).toBeNull();
    expect(nextPathFor("STAFF", "/queue?view=mine")).toBe("/queue?view=mine");
    expect(nextPathFor("STAFF", "/home")).toBeNull();
    expect(nextPathFor("ADMIN", "/admin/users")).toBe("/admin/users");
    expect(nextPathFor("ADMIN", "/administrator")).toBeNull();
    expect(nextPathFor("ADMIN", "//evil.example/admin")).toBeNull();
  });
});
