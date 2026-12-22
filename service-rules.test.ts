import { describe, expect, test } from "vitest";

import { serviceActions } from "@/lib/authz/service-rules";

/** Who may change a Service, and how (design §5, §7, US-12). */
describe("serviceActions", () => {
  const admin = { id: "a", role: "ADMIN" as const, departmentId: null };
  const staff = { id: "s", role: "STAFF" as const, departmentId: 1 };
  const student = { id: "t", role: "STUDENT" as const, departmentId: null };

  test("an admin edits any service and switches it on or off", () => {
    expect(serviceActions(admin, { isActive: true, requestCount: 0 })).toEqual({
      edit: true,
      changeCategory: true,
      activate: false,
      deactivate: true,
    });
    expect(serviceActions(admin, { isActive: false, requestCount: 0 })).toMatchObject({
      activate: true,
      deactivate: false,
    });
  });

  test("the category is fixed once the service has any request", () => {
    expect(serviceActions(admin, { isActive: true, requestCount: 1 })).toMatchObject({
      edit: true,
      changeCategory: false,
    });
  });

  test("staff and students may do nothing", () => {
    for (const actor of [staff, student]) {
      expect(serviceActions(actor, { isActive: true, requestCount: 0 })).toEqual({
        edit: false,
        changeCategory: false,
        activate: false,
        deactivate: false,
      });
    }
  });
});
