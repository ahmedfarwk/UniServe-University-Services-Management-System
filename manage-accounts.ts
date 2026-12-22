import { Prisma, type PrismaClient, type Role } from "@/generated/prisma/client";
import { recordAudit } from "@/lib/auth/audit";
import { BusyError } from "@/lib/auth/limiter";
import { hashPassword } from "@/lib/auth/password";
import { lockIdentifier } from "@/lib/auth/password-gate";
import { attemptKeyOf } from "@/lib/auth/input";
import { accountActions, type AccountActions } from "@/lib/authz/account-rules";
import type { Actor } from "@/lib/authz/request-rules";
import { lockAdmin } from "@/features/requests/locks";

import {
  checkTemporaryPassword,
  validateNewAccount,
  validateRoleChange,
  type NewAccountField,
} from "./account-input";

type Tx = Prisma.TransactionClient;

/**
 * Account management (design §6.7, US-15). Every operation:
 * - re-reads the acting admin under a lock, inside the transaction, and checks the shared
 *   rules in lib/authz/account-rules.ts against facts read there, never against the page;
 * - takes one lock for all account management first, the same one the database's
 *   last-admin check takes, so two admins removing each other run one after the other;
 * - writes its change, the timeline rows of any requests it unassigns, and its audit event in
 *   one transaction. Passwords are hashed before the transaction and never stored or logged.
 */

export type AccountRefusal =
  /** Not an active admin, or not something any admin may do to this account. */
  | "notAllowed"
  | "notFound"
  /** An admin's own account: changed on Change password, never removed by themselves. */
  | "self"
  /** The only active admin left. */
  | "lastAdmin"
  /** Already so: another admin got there first, or the page was out of date. */
  | "unchanged";

type Refused = { ok: false; reason: AccountRefusal };
type Invalid<F extends string> = {
  ok: false;
  reason: "invalid";
  fieldErrors: Partial<Record<F, string>>;
};
type Busy = { ok: false; reason: "busy" };

const ACCOUNTS_LOCK = "uniserve:active-admins";
const MAX_ID = 64;

async function lockAccounts(tx: Tx): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${ACCOUNTS_LOCK}))`;
}

type Target = {
  id: string;
  role: Role;
  isActive: boolean;
  username: string | null;
  studentCode: string | null;
  departmentId: number | null;
};

/**
 * The account being changed, locked FOR NO KEY UPDATE: it still waits for anyone holding it
 * FOR SHARE (an assignment to them, their own request actions), but not for a foreign-key
 * check, so a status change that notifies them can't deadlock with this change.
 */
async function lockTarget(tx: Tx, userId: string): Promise<Target | null> {
  if (userId.length === 0 || userId.length > MAX_ID) return null;
  const [row] = await tx.$queryRaw<Target[]>`
    SELECT "id", "role", "isActive", "username", "studentCode", "departmentId"
    FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  return row ?? null;
}

async function isLastActiveAdmin(tx: Tx, target: Target): Promise<boolean> {
  if (target.role !== "ADMIN" || !target.isActive) return false;
  const others = await tx.user.count({
    where: { role: "ADMIN", isActive: true, id: { not: target.id } },
  });
  return others === 0;
}

/**
 * The checks every operation on an existing account starts with, in this order: the lock,
 * the acting admin, the account, then what the shared rules allow.
 */
async function begin(
  tx: Tx,
  actor: Actor,
  userId: string,
): Promise<
  { ok: true; admin: Actor; target: Target; allowed: AccountActions; lastAdmin: boolean } | Refused
> {
  await lockAccounts(tx);
  const admin = await lockAdmin(tx, actor);
  if (!admin) return { ok: false, reason: "notAllowed" };
  const target = await lockTarget(tx, userId);
  if (!target) return { ok: false, reason: "notFound" };
  if (target.id === admin.id) return { ok: false, reason: "self" };
  const lastAdmin = await isLastActiveAdmin(tx, target);
  const allowed = accountActions(admin, { ...target, isLastActiveAdmin: lastAdmin });
  return { ok: true, admin, target, allowed, lastAdmin };
}

/**
 * Hands a staff member's open requests back to their department's queue, each with its
 * UNASSIGNED timeline row (design §6.3). The rows are locked first; one reassigned meanwhile
 * no longer matches and is left alone.
 */
async function unassignOpenRequests(tx: Tx, staffId: string, adminId: string): Promise<number> {
  const open = await tx.$queryRaw<{ id: number }[]>`
    SELECT "id" FROM "ServiceRequest"
    WHERE "assignedStaffId" = ${staffId} AND "status" IN ('PENDING', 'IN_PROGRESS')
    ORDER BY "id" FOR NO KEY UPDATE`;
  for (const { id } of open) {
    await tx.serviceRequest.update({ where: { id }, data: { assignedStaffId: null } });
    await tx.requestStatusHistory.create({
      data: { requestId: id, kind: "UNASSIGNED", changedById: adminId },
    });
  }
  return open.length;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

async function departmentExists(tx: Tx, departmentId: number | null): Promise<boolean> {
  if (departmentId === null) return true;
  return (await tx.department.count({ where: { id: departmentId } })) === 1;
}

const USERNAME_TAKEN = "This username is taken. Choose another one.";
const EMPLOYEE_ID_TAKEN = "This employee ID already belongs to another account.";
const NO_DEPARTMENT = "Choose one of the departments in the list.";

// ---------------------------------------------------------------- creating

export type CreateAccountResult =
  | { ok: true; id: string; username: string }
  | Invalid<NewAccountField>
  | Busy
  | { ok: false; reason: "notAllowed" };

/** A Staff Member or Admin account with a Temporary Password (design §6.7). */
export async function createAccount(
  db: PrismaClient,
  input: {
    actor: Actor;
    input: Parameters<typeof validateNewAccount>[0];
    clientKey: string;
  },
): Promise<CreateAccountResult> {
  if (input.actor.role !== "ADMIN") return { ok: false, reason: "notAllowed" };
  const checked = validateNewAccount(input.input);
  if (!checked.ok) return { ok: false, reason: "invalid", fieldErrors: checked.fieldErrors };
  const account = checked.value;

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(account.password);
  } catch (error) {
    if (error instanceof BusyError) return { ok: false, reason: "busy" };
    throw error;
  }

  const taken = async (tx: Tx | PrismaClient): Promise<Invalid<NewAccountField> | null> => {
    const fieldErrors: Partial<Record<NewAccountField, string>> = {};
    if (await tx.user.count({ where: { username: account.username } })) {
      fieldErrors.username = USERNAME_TAKEN;
    }
    if (
      account.employeeId &&
      (await tx.user.count({ where: { employeeId: account.employeeId } }))
    ) {
      fieldErrors.employeeId = EMPLOYEE_ID_TAKEN;
    }
    return Object.keys(fieldErrors).length ? { ok: false, reason: "invalid", fieldErrors } : null;
  };

  try {
    return await db.$transaction(async (tx): Promise<CreateAccountResult> => {
      await lockAccounts(tx);
      const admin = await lockAdmin(tx, input.actor);
      if (!admin) return { ok: false, reason: "notAllowed" };
      if (!(await departmentExists(tx, account.departmentId))) {
        return { ok: false, reason: "invalid", fieldErrors: { departmentId: NO_DEPARTMENT } };
      }
      const conflict = await taken(tx);
      if (conflict) return conflict;
      const user = await tx.user.create({
        data: {
          role: account.role,
          username: account.username,
          fullName: account.fullName,
          employeeId: account.employeeId,
          departmentId: account.departmentId,
          passwordHash,
          mustChangePassword: true,
        },
        select: { id: true },
      });
      await recordAudit(tx, {
        action: "ACCOUNT_CREATED",
        clientKey: input.clientKey,
        actorId: admin.id,
        targetId: user.id,
        detail: `${account.role} ${account.username}`,
      });
      return { ok: true, id: user.id, username: account.username };
    });
  } catch (error) {
    // Another account took the name between the check and the insert.
    if (isUniqueViolation(error)) {
      const conflict = await taken(db);
      if (conflict) return conflict;
    }
    throw error;
  }
}

// ---------------------------------------------------------------- password reset

export type ResetPasswordResult =
  { ok: true; endedSessions: number } | Invalid<"password"> | Busy | Refused;

/**
 * A new Temporary Password (design §6.7): the user must change it at their next sign-in, and
 * every session of theirs ends. Sign-ins and password changes in flight re-read the hash under
 * a row lock before they create a session, so they can't outlive the reset.
 */
export async function resetPassword(
  db: PrismaClient,
  input: { actor: Actor; userId: string; password: string; clientKey: string },
): Promise<ResetPasswordResult> {
  if (input.actor.role !== "ADMIN") return { ok: false, reason: "notAllowed" };
  if (input.userId === input.actor.id) return { ok: false, reason: "self" };
  const target = await db.user.findUnique({
    where: { id: input.userId.slice(0, MAX_ID) },
    select: { username: true, studentCode: true },
  });
  if (!target) return { ok: false, reason: "notFound" };
  const problem = checkTemporaryPassword(
    input.password,
    target.username ?? target.studentCode ?? "",
  );
  if (problem) return { ok: false, reason: "invalid", fieldErrors: { password: problem } };

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(input.password);
  } catch (error) {
    if (error instanceof BusyError) return { ok: false, reason: "busy" };
    throw error;
  }

  return db.$transaction(async (tx): Promise<ResetPasswordResult> => {
    const start = await begin(tx, input.actor, input.userId);
    if (!start.ok) return start;
    if (!start.allowed.resetPassword) return { ok: false, reason: "notAllowed" };
    const ended = await tx.session.deleteMany({ where: { userId: start.target.id } });
    await tx.user.update({
      where: { id: start.target.id },
      data: { passwordHash, mustChangePassword: true },
    });
    await recordAudit(tx, {
      action: "PASSWORD_RESET",
      clientKey: input.clientKey,
      actorId: start.admin.id,
      targetId: start.target.id,
      detail: `${plural(ended.count, "session")} ended`,
    });
    return { ok: true, endedSessions: ended.count };
  });
}

// ---------------------------------------------------------------- activation

export type SetActiveResult = { ok: true; endedSessions: number; unassigned: number } | Refused;

/**
 * Deactivation ends every session and, for a Staff Member, hands their open requests back to
 * the department queue (design §6.7). Activation lets the account sign in again.
 */
export async function setAccountActive(
  db: PrismaClient,
  input: {
    actor: Actor;
    userId: string;
    active: boolean;
    clientKey: string;
    /** Tests only: runs after every write, before the transaction commits. */
    beforeCommit?: () => Promise<void>;
  },
): Promise<SetActiveResult> {
  if (input.actor.role !== "ADMIN") return { ok: false, reason: "notAllowed" };
  return db.$transaction(async (tx): Promise<SetActiveResult> => {
    const start = await begin(tx, input.actor, input.userId);
    if (!start.ok) return start;
    const { admin, target } = start;
    if (target.isActive === input.active) return { ok: false, reason: "unchanged" };
    if (!input.active && start.lastAdmin) return { ok: false, reason: "lastAdmin" };
    if (!(input.active ? start.allowed.activate : start.allowed.deactivate)) {
      return { ok: false, reason: "notAllowed" };
    }

    let unassigned = 0;
    let endedSessions = 0;
    if (!input.active) {
      if (target.role === "STAFF") unassigned = await unassignOpenRequests(tx, target.id, admin.id);
      endedSessions = (await tx.session.deleteMany({ where: { userId: target.id } })).count;
    }
    await tx.user.update({ where: { id: target.id }, data: { isActive: input.active } });
    await recordAudit(tx, {
      action: input.active ? "USER_ACTIVATED" : "USER_DEACTIVATED",
      clientKey: input.clientKey,
      actorId: admin.id,
      targetId: target.id,
      detail: input.active
        ? null
        : `${plural(unassigned, "open request")} unassigned; ${plural(endedSessions, "session")} ended`,
    });
    await input.beforeCommit?.();
    return { ok: true, endedSessions, unassigned };
  });
}

// ---------------------------------------------------------------- role change

export type ChangeRoleResult =
  | { ok: true; endedSessions: number; unassigned: number }
  | Invalid<"role" | "employeeId" | "departmentId">
  | Refused;

/**
 * Between Staff Member and Admin only (design §6.7). To Admin: department and employee ID are
 * cleared and open requests go back to the queue. To Staff Member: a department and an unused
 * employee ID come with it. Either way every session ends, so no page keeps the old role.
 */
export async function changeRole(
  db: PrismaClient,
  input: {
    actor: Actor;
    userId: string;
    input: Parameters<typeof validateRoleChange>[0];
    clientKey: string;
  },
): Promise<ChangeRoleResult> {
  if (input.actor.role !== "ADMIN") return { ok: false, reason: "notAllowed" };
  const checked = validateRoleChange(input.input);

  try {
    return await db.$transaction(async (tx): Promise<ChangeRoleResult> => {
      const start = await begin(tx, input.actor, input.userId);
      if (!start.ok) return start;
      const { admin, target } = start;
      if (target.role === "STUDENT") return { ok: false, reason: "notAllowed" };
      if (!checked.ok) return { ok: false, reason: "invalid", fieldErrors: checked.fieldErrors };
      const change = checked.value;
      if (target.role === change.role) return { ok: false, reason: "unchanged" };
      if (start.lastAdmin) return { ok: false, reason: "lastAdmin" };
      if (!start.allowed.changeRole) return { ok: false, reason: "notAllowed" };
      if (!(await departmentExists(tx, change.departmentId))) {
        return { ok: false, reason: "invalid", fieldErrors: { departmentId: NO_DEPARTMENT } };
      }
      if (
        change.employeeId &&
        (await tx.user.count({ where: { employeeId: change.employeeId } }))
      ) {
        return { ok: false, reason: "invalid", fieldErrors: { employeeId: EMPLOYEE_ID_TAKEN } };
      }

      const unassigned =
        target.role === "STAFF" ? await unassignOpenRequests(tx, target.id, admin.id) : 0;
      const ended = await tx.session.deleteMany({ where: { userId: target.id } });
      await tx.user.update({
        where: { id: target.id },
        data: {
          role: change.role,
          departmentId: change.departmentId,
          employeeId: change.employeeId,
        },
      });
      await recordAudit(tx, {
        action: "ROLE_CHANGED",
        clientKey: input.clientKey,
        actorId: admin.id,
        targetId: target.id,
        detail: `${target.role} to ${change.role}; ${plural(unassigned, "request")} unassigned`,
      });
      return { ok: true, endedSessions: ended.count, unassigned };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, reason: "invalid", fieldErrors: { employeeId: EMPLOYEE_ID_TAKEN } };
    }
    throw error;
  }
}

// ---------------------------------------------------------------- lockout

export type ClearLockoutResult = { ok: true; cleared: number } | Refused;

/**
 * Clears a sign-in lockout (design §6.7): the account's failed sign-in attempts, from every
 * client, under the same identifier lock sign-in takes. The account row isn't locked, so a
 * sign-in or password change running for this account can't deadlock with it.
 */
export async function clearLockout(
  db: PrismaClient,
  input: { actor: Actor; userId: string; clientKey: string },
): Promise<ClearLockoutResult> {
  if (input.actor.role !== "ADMIN") return { ok: false, reason: "notAllowed" };
  return db.$transaction(async (tx): Promise<ClearLockoutResult> => {
    await lockAccounts(tx);
    const admin = await lockAdmin(tx, input.actor);
    if (!admin) return { ok: false, reason: "notAllowed" };
    if (input.userId.length === 0 || input.userId.length > MAX_ID) {
      return { ok: false, reason: "notFound" };
    }
    const target = await tx.user.findUnique({
      where: { id: input.userId },
      select: { id: true, role: true, isActive: true, username: true, studentCode: true },
    });
    if (!target) return { ok: false, reason: "notFound" };
    if (target.id === admin.id) return { ok: false, reason: "self" };
    const allowed = accountActions(admin, { ...target, isLastActiveAdmin: false });
    if (!allowed.clearLockout) return { ok: false, reason: "notAllowed" };
    const identifier = attemptKeyOf(target)!;
    await lockIdentifier(tx, identifier);
    const cleared = await tx.loginAttempt.deleteMany({
      where: { kind: "SIGN_IN", identifier, succeeded: false },
    });
    await recordAudit(tx, {
      action: "LOCKOUT_CLEARED",
      clientKey: input.clientKey,
      actorId: admin.id,
      targetId: target.id,
      detail: `${plural(cleared.count, "failed sign-in")} cleared`,
    });
    return { ok: true, cleared: cleared.count };
  });
}
