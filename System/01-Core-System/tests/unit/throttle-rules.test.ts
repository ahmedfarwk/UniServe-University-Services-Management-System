import { describe, expect, test } from "vitest";

import { blockedUntil, slowdownMs, LOCK_MS } from "@/lib/auth/throttle-rules";

const now = Date.parse("2026-12-14T10:00:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60_000);

describe("sign-in block: 5 failures within 15 minutes pause that pair for 15 minutes", () => {
  test("four failures never block", () => {
    expect(blockedUntil([ago(1), ago(2), ago(3), ago(4)], now)).toBeNull();
  });

  test("the fifth failure blocks until 15 minutes after it", () => {
    const until = blockedUntil([ago(1), ago(2), ago(3), ago(4), ago(5)], now);
    expect(until?.getTime()).toBe(ago(1).getTime() + LOCK_MS);
  });

  test("five failures spread over more than 15 minutes don't block", () => {
    expect(blockedUntil([ago(1), ago(5), ago(9), ago(13), ago(17)], now)).toBeNull();
  });

  test("the block ends 15 minutes after the fifth failure", () => {
    expect(blockedUntil([ago(16), ago(17), ago(18), ago(19), ago(20)], now)).toBeNull();
  });
});

describe("identifier-wide slowdown", () => {
  test("no delay below 20 failures, then a growing delay capped at 5 seconds", () => {
    expect(slowdownMs(19)).toBe(0);
    expect(slowdownMs(20)).toBeGreaterThan(0);
    expect(slowdownMs(25)).toBeGreaterThan(slowdownMs(20));
    expect(slowdownMs(500)).toBe(5_000);
  });
});
