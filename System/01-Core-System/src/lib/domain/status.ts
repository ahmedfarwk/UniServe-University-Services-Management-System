/**
 * Request Status rules (design §6.1). The database enforces the same table
 * through a trigger, so a bug in the app can't move a Request backwards.
 */
export type RequestStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED" | "REJECTED";

export const ALLOWED_TRANSITIONS: Readonly<Record<RequestStatus, readonly RequestStatus[]>> = {
  PENDING: ["IN_PROGRESS", "REJECTED"],
  IN_PROGRESS: ["COMPLETED", "REJECTED"],
  COMPLETED: [],
  REJECTED: [],
};

export function canTransition(from: RequestStatus, to: RequestStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function isFinalStatus(status: RequestStatus): boolean {
  return ALLOWED_TRANSITIONS[status].length === 0;
}
