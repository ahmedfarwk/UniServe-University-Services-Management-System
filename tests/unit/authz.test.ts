import { describe, expect, test } from "vitest";

import { can, CAPABILITIES, type Capability } from "@/lib/authz/capabilities";
import {
  canAssign,
  canBeAssigned,
  canChangeStatus,
  canCommentOn,
  canViewRequest,
  commentBlock,
  statusChoices,
  type Actor,
  type RequestFacts,
} from "@/lib/authz/request-rules";
import type { RequestStatus } from "@/lib/domain/status";

const student: Actor = { id: "s1", role: "STUDENT", departmentId: null };
const otherStudent: Actor = { id: "s2", role: "STUDENT", departmentId: null };
const staff: Actor = { id: "t1", role: "STAFF", departmentId: 7 };
const colleague: Actor = { id: "t2", role: "STAFF", departmentId: 7 };
const outsider: Actor = { id: "t3", role: "STAFF", departmentId: 8 };
const admin: Actor = { id: "a1", role: "ADMIN", departmentId: null };

const request = (over: Partial<RequestFacts> = {}): RequestFacts => ({
  studentId: "s1",
  departmentId: 7,
  assignedStaffId: "t1",
  status: "IN_PROGRESS",
  ...over,
});

describe("capabilities (design §7)", () => {
  // The spec's table, row by row: who holds each capability.
  const table: [Capability, ("STUDENT" | "STAFF" | "ADMIN")[]][] = [
    ["submitRequest", ["STUDENT"]],
    ["viewOwnRequests", ["STUDENT"]],
    ["viewRequest", ["STUDENT", "STAFF", "ADMIN"]],
    ["commentOnRequest", ["STUDENT", "STAFF", "ADMIN"]],
    ["changeRequestStatus", ["STAFF", "ADMIN"]],
    ["assignRequests", ["ADMIN"]],
    ["viewDepartmentQueue", ["STAFF"]],
    ["viewAllRequests", ["ADMIN"]],
    ["viewDashboard", ["ADMIN"]],
    ["manageServicesAndUsers", ["ADMIN"]],
    ["viewNotifications", ["STUDENT", "STAFF"]],
  ];

  test.each(table)("%s belongs to %j and nobody else", (capability, holders) => {
    for (const role of ["STUDENT", "STAFF", "ADMIN"] as const) {
      expect(can(role, capability), role).toBe(holders.includes(role));
    }
  });

  test("the table lists nothing the spec doesn't", () => {
    const listed = new Set(Object.values(CAPABILITIES).flat());
    expect([...listed].sort()).toEqual(table.map(([c]) => c).sort());
  });
});

describe("who can see a request", () => {
  test("a student sees only their own", () => {
    expect(canViewRequest(student, request())).toBe(true);
    expect(canViewRequest(otherStudent, request())).toBe(false);
  });

  test("staff see every request of their own department, assigned or not", () => {
    expect(canViewRequest(staff, request())).toBe(true);
    expect(canViewRequest(colleague, request())).toBe(true);
    expect(canViewRequest(colleague, request({ assignedStaffId: null }))).toBe(true);
    expect(canViewRequest(outsider, request())).toBe(false);
  });

  test("staff without a department see nothing", () => {
    expect(canViewRequest({ ...staff, departmentId: null }, request())).toBe(false);
  });

  test("admins see all", () => {
    expect(canViewRequest(admin, request({ departmentId: 99 }))).toBe(true);
  });
});

describe("who can comment", () => {
  test("the student on their own open request", () => {
    expect(canCommentOn(student, request())).toBe(true);
    expect(canCommentOn(student, request({ status: "PENDING", assignedStaffId: null }))).toBe(true);
    expect(canCommentOn(otherStudent, request())).toBe(false);
  });

  test("staff only on requests assigned to them in their department", () => {
    expect(canCommentOn(staff, request())).toBe(true);
    expect(canCommentOn(colleague, request())).toBe(false);
    expect(canCommentOn(staff, request({ assignedStaffId: null }))).toBe(false);
    expect(canCommentOn(staff, request({ departmentId: 8 }))).toBe(false);
  });

  test("admins on any open request", () => {
    expect(canCommentOn(admin, request({ assignedStaffId: null }))).toBe(true);
  });

  test("nobody on a completed or rejected request", () => {
    for (const status of ["COMPLETED", "REJECTED"] as const) {
      for (const actor of [student, staff, admin]) {
        expect(canCommentOn(actor, request({ status })), `${actor.role} ${status}`).toBe(false);
      }
    }
  });

  test("the reason a comment box isn't offered", () => {
    expect(commentBlock(staff, request())).toBeNull();
    expect(commentBlock(staff, request({ status: "COMPLETED" }))).toBe("final");
    expect(commentBlock(colleague, request())).toBe("notAssigned");
  });
});

describe("who can change the status", () => {
  const all: RequestStatus[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"];

  test("only the allowed moves, by the assigned staff member", () => {
    for (const from of all) {
      for (const to of all) {
        const allowed =
          (from === "PENDING" && (to === "IN_PROGRESS" || to === "REJECTED")) ||
          (from === "IN_PROGRESS" && (to === "COMPLETED" || to === "REJECTED"));
        expect(canChangeStatus(staff, request({ status: from }), to), `${from}→${to}`).toBe(
          allowed,
        );
      }
    }
  });

  test("never by students, colleagues, staff of another department or unassigned staff", () => {
    expect(canChangeStatus(student, request(), "COMPLETED")).toBe(false);
    expect(canChangeStatus(colleague, request(), "COMPLETED")).toBe(false);
    expect(canChangeStatus(outsider, request({ assignedStaffId: "t3" }), "COMPLETED")).toBe(false);
    expect(
      canChangeStatus(staff, request({ status: "PENDING", assignedStaffId: null }), "IN_PROGRESS"),
    ).toBe(false);
    expect(
      canChangeStatus(staff, request({ status: "PENDING", assignedStaffId: null }), "REJECTED"),
    ).toBe(false);
  });

  test("admins may reject a pending request nobody is assigned to, but not start it", () => {
    const unassigned = request({ status: "PENDING", assignedStaffId: null });
    expect(canChangeStatus(admin, unassigned, "REJECTED")).toBe(true);
    expect(canChangeStatus(admin, unassigned, "IN_PROGRESS")).toBe(false);
    expect(canChangeStatus(admin, request({ status: "PENDING" }), "IN_PROGRESS")).toBe(true);
  });

  test("the choices offered match the rules", () => {
    expect(statusChoices(staff, request({ status: "PENDING" }))).toEqual([
      "IN_PROGRESS",
      "REJECTED",
    ]);
    expect(statusChoices(staff, request())).toEqual(["COMPLETED", "REJECTED"]);
    expect(statusChoices(staff, request({ status: "COMPLETED" }))).toEqual([]);
    expect(statusChoices(colleague, request())).toEqual([]);
  });
});

describe("who can assign, and to whom (design §6.3, SFR-15)", () => {
  test("only admins assign, and only open requests", () => {
    for (const status of ["PENDING", "IN_PROGRESS"] as const) {
      expect(canAssign(admin, request({ status }))).toBe(true);
      for (const someone of [student, staff, colleague, outsider]) {
        expect(canAssign(someone, request({ status })), someone.id).toBe(false);
      }
    }
    for (const status of ["COMPLETED", "REJECTED"] as const) {
      expect(canAssign(admin, request({ status }))).toBe(false);
    }
  });

  test("only an active staff member of the request's own department can be given it", () => {
    const r = request({ departmentId: 7 });
    expect(canBeAssigned({ role: "STAFF", isActive: true, departmentId: 7 }, r)).toBe(true);
    expect(canBeAssigned({ role: "STAFF", isActive: false, departmentId: 7 }, r)).toBe(false);
    expect(canBeAssigned({ role: "STAFF", isActive: true, departmentId: 8 }, r)).toBe(false);
    expect(canBeAssigned({ role: "STAFF", isActive: true, departmentId: null }, r)).toBe(false);
    expect(canBeAssigned({ role: "ADMIN", isActive: true, departmentId: null }, r)).toBe(false);
    expect(canBeAssigned({ role: "STUDENT", isActive: true, departmentId: null }, r)).toBe(false);
  });
});
