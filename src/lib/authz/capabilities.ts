/**
 * Who may do what (design §7). Pure: a page or Server Action checks the capability first,
 * then the request-level rules in request-rules.ts, then validates its input.
 */
export type Role = "STUDENT" | "STAFF" | "ADMIN";

export type Capability =
  /** Browse active Services and submit a Request. */
  | "submitRequest"
  /** The student's own Home and My Requests. */
  | "viewOwnRequests"
  /** Open a Request page; which Requests is decided by canViewRequest. */
  | "viewRequest"
  /** Comment; on which Requests is decided by canCommentOn. */
  | "commentOnRequest"
  /** Change a status; which moves on which Requests is decided by canChangeStatus. */
  | "changeRequestStatus"
  /** Assign and reassign; which Requests, and to whom, is decided by canAssign and canBeAssigned. */
  | "assignRequests"
  | "viewDepartmentQueue"
  | "viewAllRequests"
  /** The admin dashboard: system-wide figures (US-11). */
  | "viewDashboard"
  /** Services and Users (B8). */
  | "manageServicesAndUsers"
  | "viewNotifications";

export const CAPABILITIES: Readonly<Record<Role, readonly Capability[]>> = {
  STUDENT: [
    "submitRequest",
    "viewOwnRequests",
    "viewRequest",
    "commentOnRequest",
    "viewNotifications",
  ],
  STAFF: [
    "viewRequest",
    "commentOnRequest",
    "changeRequestStatus",
    "viewDepartmentQueue",
    "viewNotifications",
  ],
  ADMIN: [
    "viewRequest",
    "commentOnRequest",
    "changeRequestStatus",
    "assignRequests",
    "viewAllRequests",
    "viewDashboard",
    "manageServicesAndUsers",
  ],
};

export function can(role: Role, capability: Capability): boolean {
  return CAPABILITIES[role].includes(capability);
}
