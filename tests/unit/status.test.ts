import { describe, expect, test } from "vitest";
import { ALLOWED_TRANSITIONS, canTransition, isFinalStatus } from "@/lib/domain/status";

describe("request status transitions", () => {
  test.each([
    ["PENDING", "IN_PROGRESS"],
    ["PENDING", "REJECTED"],
    ["IN_PROGRESS", "COMPLETED"],
    ["IN_PROGRESS", "REJECTED"],
  ] as const)("allows %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  test.each([
    ["PENDING", "COMPLETED"],
    ["PENDING", "PENDING"],
    ["IN_PROGRESS", "PENDING"],
    ["COMPLETED", "IN_PROGRESS"],
    ["COMPLETED", "REJECTED"],
    ["REJECTED", "PENDING"],
    ["REJECTED", "IN_PROGRESS"],
  ] as const)("refuses %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  test("Completed and Rejected are final", () => {
    expect(isFinalStatus("COMPLETED")).toBe(true);
    expect(isFinalStatus("REJECTED")).toBe(true);
    expect(isFinalStatus("PENDING")).toBe(false);
    expect(isFinalStatus("IN_PROGRESS")).toBe(false);
    expect(ALLOWED_TRANSITIONS.COMPLETED).toEqual([]);
    expect(ALLOWED_TRANSITIONS.REJECTED).toEqual([]);
  });
});
