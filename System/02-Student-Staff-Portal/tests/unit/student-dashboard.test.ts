import { describe, expect, test } from "vitest";

import { greetingFor, routeFromHistory } from "@/features/dashboard/student-dashboard";

const at = (iso: string) => new Date(iso);

describe("a request's route from its history", () => {
  test("a new request is at Submitted, dated when it was created", () => {
    expect(routeFromHistory(at("2026-12-01T08:00:00Z"), [], "PENDING")).toEqual({
      path: ["PENDING"],
      dates: { PENDING: "2026-12-01T08:00:00.000Z" },
    });
  });

  test("status changes add stops in order, with their dates; other history rows are ignored", () => {
    const route = routeFromHistory(
      at("2026-12-01T08:00:00Z"),
      [
        { kind: "CREATED", newStatus: "PENDING", changedAt: at("2026-12-01T08:00:00Z") },
        { kind: "ASSIGNED", newStatus: null, changedAt: at("2026-12-01T09:00:00Z") },
        { kind: "STATUS_CHANGED", newStatus: "IN_PROGRESS", changedAt: at("2026-12-02T10:00:00Z") },
        { kind: "STATUS_CHANGED", newStatus: "COMPLETED", changedAt: at("2026-12-03T11:00:00Z") },
      ],
      "COMPLETED",
    );
    expect(route).toEqual({
      path: ["PENDING", "IN_PROGRESS", "COMPLETED"],
      dates: {
        PENDING: "2026-12-01T08:00:00.000Z",
        IN_PROGRESS: "2026-12-02T10:00:00.000Z",
        COMPLETED: "2026-12-03T11:00:00.000Z",
      },
    });
  });

  test("the request's own status wins if the history is missing a step", () => {
    expect(routeFromHistory(at("2026-12-01T08:00:00Z"), [], "REJECTED").path).toEqual([
      "PENDING",
      "REJECTED",
    ]);
  });
});

describe("the greeting follows the time of day at the university", () => {
  test("morning, afternoon and evening in Cairo time", () => {
    // Cairo is UTC+2 in December.
    expect(greetingFor(at("2026-12-14T05:30:00Z"))).toBe("Good morning");
    expect(greetingFor(at("2026-12-14T10:30:00Z"))).toBe("Good afternoon");
    expect(greetingFor(at("2026-12-14T16:30:00Z"))).toBe("Good evening");
    expect(greetingFor(at("2026-12-14T23:30:00Z"))).toBe("Good evening");
  });
});
