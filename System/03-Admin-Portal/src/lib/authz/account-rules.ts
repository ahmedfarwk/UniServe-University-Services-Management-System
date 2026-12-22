import { can, type Role } from "./capabilities";
import type { Actor } from "./request-rules";

/**
 * Account-level rules (design §6.7, §7). Pure: over facts read from the database inside the
 * transaction that acts on them, never over values sent by the browser.
 */
export type AccountFacts = {
  id: string;
  role: Role;
  isActive: boolean;
  /** The only active admin left: removing them would leave nobody to manage the system. */
  isLastActiveAdmin: boolean;
};

export type AccountActions = {
  resetPassword: boolean;
  deactivate: boolean;
  activate: boolean;
  /** Between Staff Member and Admin only; a student's role never changes. */
  changeRole: boolean;
  clearLockout: boolean;
};

const NONE: AccountActions = {
  resetPassword: false,
  deactivate: false,
  activate: false,
  changeRole: false,
  clearLockout: false,
};

/** What `actor` may do to the account. An admin's own account is changed on Change password. */
export function accountActions(actor: Actor, target: AccountFacts): AccountActions {
  if (!can(actor.role, "manageServicesAndUsers") || actor.id === target.id) return NONE;
  const lastAdmin = target.role === "ADMIN" && target.isLastActiveAdmin;
  return {
    resetPassword: true,
    deactivate: target.isActive && !lastAdmin,
    activate: !target.isActive,
    changeRole: target.role !== "STUDENT" && !lastAdmin,
    clearLockout: true,
  };
}
