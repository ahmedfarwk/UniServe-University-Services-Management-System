import { describe, expect, test } from "vitest";

import { adminRequestsAddress, parseAdminRequestParams } from "@/features/admin/requests-params";

describe("All requests address", () => {
  test("the dashboard's 30-day figures open a list of exactly those requests", () => {
    expect(adminRequestsAddress({ status: "COMPLETED", closedRecently: true })).toBe(
      "/admin/requests?status=COMPLETED&closed=30d",
    );
    expect(parseAdminRequestParams({ closed: "yes" }).closedRecently).toBe(false);
  });

  test("defaults: open requests, waiting longest first, every department", () => {
    expect(parseAdminRequestParams({})).toEqual({
      query: "",
      status: "open",
      departmentId: null,
      categoryId: null,
      serviceId: null,
      assignment: "any",
      sort: "oldest",
      closedRecently: false,
      page: 1,
    });
  });

  test("reads every filter, trimming the search and capping it at 100 characters", () => {
    expect(
      parseAdminRequestParams({
        q: `  ${"x".repeat(120)}  `,
        status: "REJECTED",
        department: "3",
        category: "12",
        service: "7",
        assigned: "unassigned",
        sort: "updated",
        closed: "30d",
        page: "4",
      }),
    ).toEqual({
      query: "x".repeat(100),
      status: "REJECTED",
      departmentId: 3,
      categoryId: 12,
      serviceId: 7,
      assignment: "unassigned",
      sort: "updated",
      closedRecently: true,
      page: 4,
    });
  });

  test("odd values fall back to the defaults", () => {
    expect(
      parseAdminRequestParams({
        status: "DELETED",
        department: "-1",
        category: "1e3",
        assigned: "maybe",
        sort: "random",
        page: "0",
      }),
    ).toMatchObject({
      status: "open",
      departmentId: null,
      categoryId: null,
      assignment: "any",
      sort: "oldest",
      page: 1,
    });
    expect(parseAdminRequestParams({ department: ["2", "5"] }).departmentId).toBe(2);
    expect(parseAdminRequestParams({ service: "Room keys" }).serviceId).toBe(null);
  });

  test("addresses leave the defaults out and round-trip", () => {
    expect(adminRequestsAddress({})).toBe("/admin/requests");
    const chosen = {
      query: "wifi",
      status: "all" as const,
      departmentId: 2,
      categoryId: null,
      serviceId: 9,
      assignment: "unassigned" as const,
      sort: "newest" as const,
      closedRecently: false,
      page: 2,
    };
    const address = adminRequestsAddress(chosen);
    expect(address).toBe(
      "/admin/requests?q=wifi&status=all&department=2&service=9&assigned=unassigned&sort=newest&page=2",
    );
    const search = Object.fromEntries(new URL(address, "http://x").searchParams);
    expect(parseAdminRequestParams(search)).toEqual(chosen);
  });
});
