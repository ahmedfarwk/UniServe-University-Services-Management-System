import { describe, expect, test } from "vitest";

import { viewMarksRead } from "@/features/notifications/view-marks-read";

const from = (site?: string) => new Headers(site ? { "sec-fetch-site": site } : {});

describe("opening a request marks its notifications read", () => {
  test("when the student opens it from UniServe itself", () => {
    expect(viewMarksRead(from("same-origin"))).toBe(true);
  });

  test("when they type the address or use a bookmark", () => {
    expect(viewMarksRead(from("none"))).toBe(true);
  });

  test("when the browser doesn't say where the visit came from", () => {
    expect(viewMarksRead(from())).toBe(true);
  });

  test("never when another site sent them there", () => {
    expect(viewMarksRead(from("cross-site"))).toBe(false);
    expect(viewMarksRead(from("same-site"))).toBe(false);
  });
});
