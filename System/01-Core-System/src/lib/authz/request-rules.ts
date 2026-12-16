import { canTransition, isFinalStatus, type RequestStatus } from "@/lib/domain/status";

import { can, type Role } from "./capabilities";

/**
 * Request-level rules (design §6.1, §7). Pure functions over facts read from the database
 * inside the same transaction that acts on them, never over values sent by the browser.
 */
export type Actor = { id: string; role: Role; departmentId: number | null };

export type RequestFacts = {
  studentId: string;
  /** Derived from service → category → department, never stored on the Request. */
  departmentId: number;
  assignedStaffId: string | null;
  status: RequestStatus;
};

const inOwnDepartment = (actor: Actor, r: RequestFacts) =>
  actor.departmentId !== null && actor.departmentId === r.departmentId;

/** The assigned Staff Member, still in the Request's Department. */
const isAssignee = (actor: Actor, r: RequestFacts) =>
  actor.role === "STAFF" && r.assignedStaffId === actor.id && inOwnDepartment(actor, r);

export function canViewRequest(actor: Actor, r: RequestFacts): boolean {
  if (!can(actor.role, "viewRequest")) return false;
  switch (actor.role) {
    case "STUDENT":
      return r.studentId === actor.id;
    case "STAFF":
      return inOwnDepartment(actor, r);
    case "ADMIN":
      return true;
  }
}

/** Why the viewer can't comment, or null when they can. */
export function commentBlock(actor: Actor, r: RequestFacts): "final" | "notAssigned" | null {
  if (isFinalStatus(r.status)) return "final";
  if (!can(actor.role, "commentOnRequest") || !canViewRequest(actor, r)) return "notAssigned";
  if (actor.role === "STAFF" && !isAssignee(actor, r)) return "notAssigned";
  return null;
}

export function canCommentOn(actor: Actor, r: RequestFacts): boolean {
  return commentBlock(actor, r) === null;
}

export function canChangeStatus(actor: Actor, r: RequestFacts, to: RequestStatus): boolean {
  if (!can(actor.role, "changeRequestStatus") || !canTransition(r.status, to)) return false;
  // In Progress means someone is working on it: it needs an assignee (design §6.1).
  if (r.status === "PENDING" && to === "IN_PROGRESS" && r.assignedStaffId === null) return false;
  if (actor.role === "ADMIN") return true;
  return isAssignee(actor, r);
}

const ORDER: RequestStatus[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"];

/** The next statuses this viewer may choose, in lifecycle order. */
export function statusChoices(actor: Actor, r: RequestFacts): RequestStatus[] {
  return ORDER.filter((to) => canChangeStatus(actor, r, to));
}

/**
 * Whether the actor may assign or reassign this Request (design §6.3, SFR-15): an Admin, while
 * the Request is Pending or In Progress. Who it may go to is canBeAssigned.
 */
export function canAssign(actor: Actor, r: RequestFacts): boolean {
  return can(actor.role, "assignRequests") && !isFinalStatus(r.status);
}

export type Candidate = { role: Role; isActive: boolean; departmentId: number | null };

/** Only an active Staff Member of the Request's own Department can be given it (SFR-15). */
export function canBeAssigned(candidate: Candidate, r: RequestFacts): boolean {
  return (
    candidate.role === "STAFF" &&
    candidate.isActive &&
    candidate.departmentId !== null &&
    candidate.departmentId === r.departmentId
  );
}
