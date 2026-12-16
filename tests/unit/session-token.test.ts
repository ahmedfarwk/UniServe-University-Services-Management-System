import { describe, expect, test } from "vitest";

import { generateSessionToken, hashSessionToken, isWellFormedToken } from "@/lib/auth/token";

describe("session tokens", () => {
  test("are 32 random bytes in base64url, different every time", () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  test("are stored only as their SHA-256 hash", () => {
    const token = generateSessionToken();
    const id = hashSessionToken(token);
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).not.toContain(token);
    expect(hashSessionToken(token)).toBe(id);
  });

  test("a cookie with the wrong length or characters is rejected before hashing", () => {
    expect(isWellFormedToken(generateSessionToken())).toBe(true);
    expect(isWellFormedToken("")).toBe(false);
    expect(isWellFormedToken("a".repeat(42))).toBe(false);
    expect(isWellFormedToken("a".repeat(44))).toBe(false);
    expect(isWellFormedToken(`${"a".repeat(42)}=`)).toBe(false);
    expect(isWellFormedToken(undefined)).toBe(false);
  });
});
