import { describe, expect, test } from "vitest";

import { parseServicesParams, servicesAddress } from "@/features/services/services-params";

/** Services' search, filters, sort and page live in the address (design §8.1). */
describe("services params", () => {
  test("defaults", () => {
    expect(parseServicesParams({})).toEqual({
      query: "",
      status: "all",
      categoryId: null,
      departmentId: null,
      sort: "name",
      page: 1,
    });
  });

  test("reads every filter, and ignores anything odd", () => {
    expect(
      parseServicesParams({
        q: "  laptop ",
        status: "inactive",
        category: "4",
        department: "2",
        sort: "requests",
        page: "3",
      }),
    ).toEqual({
      query: "laptop",
      status: "inactive",
      categoryId: 4,
      departmentId: 2,
      sort: "requests",
      page: 3,
    });
    expect(
      parseServicesParams({
        q: ["a", "b"],
        status: "deleted",
        category: "0",
        department: "x",
        sort: "drop table",
        page: "-2",
      }),
    ).toEqual(parseServicesParams({ q: "a" }));
  });

  test("the search is cut to 100 characters", () => {
    expect(parseServicesParams({ q: "x".repeat(150) }).query).toHaveLength(100);
  });

  test("addresses leave defaults out", () => {
    expect(servicesAddress({})).toBe("/admin/services");
    expect(
      servicesAddress({
        query: "wifi",
        status: "active",
        categoryId: 2,
        departmentId: 1,
        sort: "newest",
        page: 2,
      }),
    ).toBe("/admin/services?q=wifi&status=active&category=2&department=1&sort=newest&page=2");
    expect(servicesAddress({ status: "all", sort: "name", page: 1 })).toBe("/admin/services");
  });
});
