import type { PrismaClient, Role } from "@/generated/prisma/client";

import { recordAudit } from "./audit";
import { attemptKeyOf } from "./input";
import { BusyError } from "./limiter";
import { hashPassword, verifyPassword } from "./password";
import {
  defaultSleep,
  lockIdentifier,
  openPasswordGate,
  settleCorrectPassword,
  withdrawAttempt,
} from "./password-gate";
import { checkNewPassword } from "./password-policy";
import { createSession, studentRecordOpen } from "./sessions";

export type PasswordChangeField = "currentPassword" | "newPassword" | "confirmPassword";

export type PasswordChangeResult =
  | {
      ok: true;
      role: Role;
      wasTemporary: boolean;
      endedSessions: number;
      token: string;
      expiresAt: Date;
    }
  | { ok: false; reason: "invalid"; fieldErrors: Partial<Record<PasswordChangeField, string>> }
  /** The current password is wrong. Counts as a failed sign-in for this account and client. */
  | { ok: false; reason: "incorrect" }
  | { ok: false; reason: "blocked" | "busy" }
  /** The session ended, the account was deactivated, or the password changed meanwhile. */
  | { ok: false; reason: "stale" };

/**
 * Field rules (design §6.4): the registration rules, plus "differs from the current one".
 * Only the two typed values are compared, so this reveals nothing about the stored password.
 */
export function validatePasswordChange(
  input: { currentPassword: string; newPassword: string; confirmPassword: string },
  identifier: string,
): Partial<Record<PasswordChangeField, string>> {
  const errors: Partial<Record<PasswordChangeField, string>> = {};
  if (!input.currentPassword) errors.currentPassword = "Enter your current password.";
  if (!input.newPassword) errors.newPassword = "Enter a new password.";
  else {
    const problem = checkNewPassword(input.newPassword, { identifier });
    if (problem) errors.newPassword = problem;
    else if (
      input.currentPassword &&
      input.newPassword.normalize("NFKC") === input.currentPassword.normalize("NFKC")
    ) {
      errors.newPassword = "Choose a password that’s different from your current one.";
    }
  }
  if (!errors.newPassword && input.newPassword) {
    if (!input.confirmPassword) errors.confirmPassword = "Enter the new password again.";
    else if (input.confirmPassword !== input.newPassword) {
      errors.confirmPassword = "The passwords don’t match. Type the same new password twice.";
    }
  }
  return errors;
}

/**
 * Change password (design §6.5, SFR-18, US-20).
 * - The current password is checked like a sign-in: counted first, and throttled.
 * - The new hash replaces only the hash that was checked, under a row lock, inside a
 *   transaction that also requires this session to still exist, so concurrent changes,
 *   resets and sign-outs win.
 * - Five wrong current passwords from one client block it and end this session.
 * - Every session of the user ends, and this browser gets a fresh one: the old cookie is
 *   worthless even if it leaked.
 */
export async function changePassword(
  db: PrismaClient,
  input: {
    userId: string;
    sessionId: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    clientKey: string;
    sleep?: (ms: number) => Promise<void>;
    /** Tests only: runs between the password check and the transaction that uses it. */
    afterPasswordCheck?: () => Promise<void>;
  },
): Promise<PasswordChangeResult> {
  const { clientKey } = input;
  const user = await db.user.findUnique({
    where: { id: input.userId },
    select: {
      id: true,
      role: true,
      isActive: true,
      studentCode: true,
      username: true,
      passwordHash: true,
      mustChangePassword: true,
    },
  });
  const identifier = user?.studentCode ?? user?.username;
  if (!user || !user.isActive || !identifier) return { ok: false, reason: "stale" };

  const fieldErrors = validatePasswordChange(input, identifier);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, reason: "invalid", fieldErrors };

  const key = attemptKeyOf(user)!;
  const gate = await openPasswordGate(db, {
    identifier: key,
    clientKey,
    blockedAction: "PASSWORD_CHANGE_BLOCKED",
    actorId: user.id,
  });
  if (gate.blocked) {
    // Too many wrong current passwords: whoever holds this session may be guessing with a
    // stolen cookie, so the session ends too (design §6.5).
    await db.session.deleteMany({ where: { id: input.sessionId, userId: user.id } });
    return { ok: false, reason: "blocked" };
  }
  if (gate.delay > 0) await (input.sleep ?? defaultSleep)(gate.delay);

  let newHash: string;
  try {
    const correct = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!correct) {
      await recordAudit(db, {
        action: "PASSWORD_CHANGE_FAILED",
        clientKey,
        actorId: user.id,
        targetId: user.id,
      });
      return { ok: false, reason: "incorrect" };
    }
    newHash = await hashPassword(input.newPassword);
  } catch (error) {
    if (!(error instanceof BusyError)) throw error;
    await withdrawAttempt(db, gate.attemptId);
    return { ok: false, reason: "busy" };
  }

  await input.afterPasswordCheck?.();
  // The hash the current password was checked against.
  let checked = user.passwordHash;
  const attempt = () =>
    db.$transaction(async (tx) => {
      await lockIdentifier(tx, key);
      // A student's record is locked before any session row, the order closing it uses
      // (record, then its sessions), so the two never wait on each other. Closed: the
      // closing already ended this browser's session (SFR-20).
      if (user.studentCode && !(await studentRecordOpen(tx, user.studentCode)).open) return null;
      const session = await tx.session.findUnique({
        where: { id: input.sessionId },
        select: { userId: true, expiresAt: true },
      });
      if (!session || session.userId !== user.id || session.expiresAt.getTime() <= Date.now()) {
        return null;
      }
      // Read under a row lock, so the audit is exact and nothing changes it before the update.
      const [row] = await tx.$queryRaw<
        { passwordHash: string; isActive: boolean; mustChangePassword: boolean }[]
      >`SELECT "passwordHash", "isActive", "mustChangePassword" FROM "User"
      WHERE "id" = ${user.id} FOR UPDATE`;
      if (row?.isActive && row.passwordHash !== checked) {
        // The hash changed after the check: a sign-in may only have upgraded the same password.
        return { kind: "hashChanged", hashNow: row.passwordHash } as const;
      }
      if (!row?.isActive) {
        // Deactivated meanwhile: the browser is told to sign in again, so this session must
        // not stay valid behind its back.
        await tx.session.deleteMany({ where: { id: input.sessionId } });
        return null;
      }
      // Only now is the password known to be the account's current one: a stale or reset
      // password never clears the account's record of failed sign-ins.
      await settleCorrectPassword(tx, key, gate.attemptId);
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash, mustChangePassword: false },
      });

      const ended = await tx.session.deleteMany({
        where: { userId: user.id, id: { not: input.sessionId } },
      });
      await tx.session.delete({ where: { id: input.sessionId } });
      const others = ended.count === 1 ? "1 other session" : `${ended.count} other sessions`;
      await recordAudit(tx, {
        action: "PASSWORD_CHANGED",
        clientKey,
        actorId: user.id,
        targetId: user.id,
        detail: `${row.mustChangePassword ? "temporary; " : ""}${others} ended`,
      });
      return {
        kind: "changed" as const,
        endedSessions: ended.count,
        wasTemporary: row.mustChangePassword,
        ...(await createSession(tx, user.id)),
      };
    });

  let outcome = await attempt();
  if (outcome?.kind === "hashChanged") {
    // Check the current password against the hash there now. An upgrade of the same
    // password lets the change go ahead; a real change or reset makes this one stale.
    let stillCorrect: boolean;
    try {
      stillCorrect = await verifyPassword(input.currentPassword, outcome.hashNow);
    } catch (error) {
      if (!(error instanceof BusyError)) throw error;
      return { ok: false, reason: "busy" };
    }
    if (stillCorrect) {
      checked = outcome.hashNow;
      outcome = await attempt();
    }
    if (outcome?.kind === "hashChanged") {
      await db.session.deleteMany({ where: { id: input.sessionId } });
      outcome = null;
    }
  }
  if (!outcome) return { ok: false, reason: "stale" };

  return {
    ok: true,
    role: user.role,
    endedSessions: outcome.endedSessions,
    wasTemporary: outcome.wasTemporary,
    token: outcome.token,
    expiresAt: outcome.expiresAt,
  };
}
