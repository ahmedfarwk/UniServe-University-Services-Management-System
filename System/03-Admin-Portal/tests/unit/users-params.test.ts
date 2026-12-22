import { describe, expect, test } from "vitest";

import { parseUsersParams, usersAddress } from "@/features/users/users-params";

describe("Users address", () => {
  test("defaults: every account, by name, first page", () => {
    expect(parseUsersParams({})).toEqual({
      query: "",
      role: "all",
      status: "all",
      departmentId: null,
      sort: "name",
      page: 1,
    });
  });

  test("reads every filter; odd values fall back to the defaults", () => {
    expect(
      parseUsersParams({
        q: `  ${"m".repeat(120)} `,
        role: "STAFF",
        status: "inactive",
        department: "4",
        sort: "newest",
        page: "3",
      }),
    ).toEqual({
      query: "m".repeat(100),
      role: "STAFF",
      status: "inactive",
      departmentId: 4,
      sort: "newest",
      page: 3,
    });
    expect(
      parseUsersParams({ role: "ROOT", status: "x", department: "-1", sort: "id", page: "0" }),
    ).toEqual(parseUsersParams({}));
  });

  test("addresses leave the defaults out and round-trip", () => {
    expect(usersAddress({})).toBe("/admin/users");
    const chosen = {
      query: "mona",
      role: "ADMIN" as const,
      status: "temporary" as const,
      departmentId: 2,
      sort: "newest" as const,
      page: 2,
    };
    const address = usersAddress(chosen);
    expect(address).toBe(
      "/admin/users?q=mona&role=ADMIN&status=temporary&department=2&sort=newest&page=2",
    );
    expect(parseUsersParams(Object.fromEntries(new URL(address, "http://x").searchParams))).toEqual(
      chosen,
    );
  });
});
