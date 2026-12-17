import { describe, expect, test } from "vitest";

import { parseQueueParams, queueAddress } from "@/features/queue/queue-params";

describe("queue addresses", () => {
  test("defaults: my requests, open ones, oldest first, page 1", () => {
    expect(parseQueueParams({})).toEqual({
      view: "mine",
      query: "",
      status: "open",
      unassignedOnly: false,
      sort: "oldest",
      page: 1,
    });
  });

  test("reads every known value", () => {
    expect(
      parseQueueParams({
        view: "department",
        q: "  printer  ",
        status: "REJECTED",
        unassigned: "1",
        sort: "updated",
        page: "3",
      }),
    ).toEqual({
      view: "department",
      query: "printer",
      status: "REJECTED",
      unassignedOnly: true,
      sort: "updated",
      page: 3,
    });
  });

  test("anything unknown falls back to the default, never to an error", () => {
    expect(
      parseQueueParams({
        view: "everyone",
        status: "RESOLVED",
        sort: "random",
        page: "-2",
        unassigned: "yes",
      }),
    ).toMatchObject({
      view: "mine",
      status: "open",
      sort: "oldest",
      page: 1,
      unassignedOnly: false,
    });
    expect(parseQueueParams({ q: "x".repeat(300) }).query).toHaveLength(100);
    expect(parseQueueParams({ status: ["IN_PROGRESS", "PENDING"] }).status).toBe("IN_PROGRESS");
  });

  test("'unassigned only' belongs to the department view", () => {
    expect(parseQueueParams({ view: "mine", unassigned: "1" }).unassignedOnly).toBe(false);
  });

  test("addresses leave the defaults out", () => {
    expect(queueAddress({})).toBe("/queue");
    expect(queueAddress({ view: "department", status: "all", unassignedOnly: true, page: 2 })).toBe(
      "/queue?view=department&status=all&unassigned=1&page=2",
    );
    expect(queueAddress({ query: " wifi ", sort: "newest" })).toBe("/queue?q=wifi&sort=newest");
  });
});
