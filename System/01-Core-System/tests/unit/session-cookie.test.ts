import { describe, expect, test } from "vitest";

import { sessionCookieConfig } from "@/lib/auth/cookie-config";

describe("session cookie", () => {
  test("over plain http (local use) it is HttpOnly, SameSite=Lax and not Secure", () => {
    expect(sessionCookieConfig("http://localhost:3000")).toEqual({
      name: "uniserve_session",
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: false },
    });
  });

  test("over https it is Secure and uses the __Host- prefix", () => {
    expect(sessionCookieConfig("https://uniserve.example.edu")).toEqual({
      name: "__Host-uniserve_session",
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: true },
    });
  });
});
