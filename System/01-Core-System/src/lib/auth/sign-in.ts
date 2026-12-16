import type { PrismaClient } from "@/generated/prisma/client";

import { recordAudit } from "./audit";
import { attemptKey, normalizeIdentifier, type SignInKind } from "./input";
import { BusyError } from "./limiter";
import { UNKNOWN_ACCOUNT, unknownAttemptKey } from "./unknown-identifier";
import { dummyHash, hashPassword, needsRehash, verifyPassword } from "./password";
import {
  defaultSleep,
  lockIdentifier,
  openPasswordGate,
  settleCorrectPassword,
  withdrawAttempt,
} from "./password-gate";
import { createSession, revokeSession, studentRecordOpen, type AuthUser } from "./sessions";

export type SignInResult =
  | { ok: true; user: Omit<AuthUser, "sessionId">; token: string; expiresAt: Date }
  | { ok: false; reason: "invalid" | "blocked" | "busy" };

const MAX_PASSWORD_INPUT = 1024;

/** Sign-in (design §3.1, §6.5). The attempt is counted before the password is checked. */
export async function signIn(
  db: PrismaClient,
  input: {
    kind: SignInKind;
    identifier: string;
    password: string;
    clientKey: string;
    previousToken?: string;
    sleep?: (ms: number) => Promise<void>;
    /** Tests only: runs between the password check and the transaction that uses it. */
    afterPasswordCheck?: () => Promise<void>;
  },
): Promise<SignInResult> {
  const { kind, clientKey, password } = input;
  const identifier = normalizeIdentifier(kind, input.identifier);
  if (!identifier || !password || password.length > MAX_PASSWORD_INPUT) {
    return { ok: false, reason: "invalid" };
  }
  const sleep = input.sleep ?? defaultSleep;

  const user =
    kind === "student"
      ? await db.user.findUnique({
          where: { studentCode: identifier },
          include: { studentRecord: { select: { isActive: true } } },
        })
      : await db.user.findUnique({
          where: { username: identifier },
          include: { studentRecord: { select: { isActive: true } } },
        });

  // Attempts are counted per kind of account too (a username may equal a student code). An
  // identifier that names no account may be a password typed in the wrong field: only a
  // keyed hash of it is stored (security audit F13).
  const key = user ? attemptKey(kind, identifier) : unknownAttemptKey(kind, identifier);
  const gate = await openPasswordGate(db, {
    identifier: key,
    clientKey,
    blockedAction: "SIGN_IN_BLOCKED",
  });
  if (gate.blocked) return { ok: false, reason: "blocked" };
  if (gate.delay > 0) await sleep(gate.delay);

  const eligible =
    user !== null &&
    user.isActive &&
    (kind === "student"
      ? user.role === "STUDENT" && user.studentRecord?.isActive === true
      : user.role === "STAFF" || user.role === "ADMIN");

  let passwordOk: boolean;
  try {
    // Unknown, inactive and wrong-role accounts take the same path against the dummy hash.
    const stored = eligible ? user.passwordHash : dummyHash();
    passwordOk = await verifyPassword(password, stored);
  } catch (error) {
    if (!(error instanceof BusyError)) throw error;
    await withdrawAttempt(db, gate.attemptId);
    return { ok: false, reason: "busy" };
  }

  if (!eligible || !passwordOk) {
    await recordAudit(db, {
      action: "SIGN_IN_FAILED",
      clientKey,
      detail: user ? identifier : UNKNOWN_ACCOUNT,
      targetId: user?.id,
    });
    return { ok: false, reason: "invalid" };
  }

  // The hash this sign-in checked, and its upgrade to the current cost if it is outdated.
  let checked = user.passwordHash;
  let upgraded = needsRehash(checked) ? await hashPassword(password).catch(() => null) : null;
  await input.afterPasswordCheck?.();

  let session: Awaited<ReturnType<typeof createSession>> | null = null;
  for (let round = 1; round <= 2 && session === null; round += 1) {
    const outcome = await db.$transaction(async (tx) => {
      await lockIdentifier(tx, key);
      // The password was checked outside this transaction. If it changed, was reset, or the
      // account was deactivated meanwhile, this sign-in used a password that no longer counts.
      // The row lock also waits for any change that doesn't take the identifier's lock.
      const [current] = await tx.$queryRaw<{ passwordHash: string; isActive: boolean }[]>`
        SELECT "passwordHash", "isActive" FROM "User" WHERE "id" = ${user.id} FOR SHARE`;
      if (!current?.isActive) return { kind: "refused" } as const;
      // A student's university record may have closed meanwhile too (SFR-20).
      if (kind === "student" && !(await studentRecordOpen(tx, identifier)).open)
        return { kind: "refused" } as const;
      if (current.passwordHash !== checked)
        return { kind: "hashChanged", hashNow: current.passwordHash } as const;
      await settleCorrectPassword(tx, key, gate.attemptId);
      if (upgraded) {
        // Only replace the hash that was checked: a password reset in between must win.
        await tx.user.updateMany({
          where: { id: user.id, passwordHash: checked },
          data: { passwordHash: upgraded },
        });
        await recordAudit(tx, {
          action: "PASSWORD_REHASHED",
          clientKey,
          actorId: user.id,
          targetId: user.id,
        });
      }
      await revokeSession(tx, input.previousToken);
      await recordAudit(tx, {
        action: "SIGN_IN_SUCCEEDED",
        clientKey,
        actorId: user.id,
        targetId: user.id,
      });
      return { kind: "ok", session: await createSession(tx, user.id) } as const;
    });

    if (outcome.kind === "ok") {
      session = outcome.session;
    } else if (outcome.kind === "hashChanged" && round === 1) {
      // The hash changed after the check. Another sign-in may only have upgraded the same
      // password to the current cost, so check the password against the hash there now: a
      // real change or reset still refuses it, an upgrade doesn't turn it into "wrong".
      let stillCorrect: boolean;
      try {
        stillCorrect = await verifyPassword(password, outcome.hashNow);
      } catch (error) {
        if (!(error instanceof BusyError)) throw error;
        await withdrawAttempt(db, gate.attemptId);
        return { ok: false, reason: "busy" };
      }
      if (!stillCorrect) break;
      checked = outcome.hashNow;
      upgraded = needsRehash(checked) ? await hashPassword(password).catch(() => null) : null;
    } else {
      break;
    }
  }

  if (!session) {
    await recordAudit(db, {
      action: "SIGN_IN_FAILED",
      clientKey,
      detail: identifier,
      targetId: user.id,
    });
    return { ok: false, reason: "invalid" };
  }

  return {
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
    user: {
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      studentCode: user.studentCode,
      username: user.username,
      departmentId: user.departmentId,
      mustChangePassword: user.mustChangePassword,
    },
  };
}
