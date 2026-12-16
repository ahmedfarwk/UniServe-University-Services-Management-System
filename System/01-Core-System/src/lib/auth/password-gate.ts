import type { PrismaClient } from "@/generated/prisma/client";

import { recordAuditCapped, type AuditAction } from "./audit";
import { blockedUntil, slowdownMs, WINDOW_MS } from "./throttle-rules";

export type PasswordGate = { blocked: true } | { blocked: false; attemptId: number; delay: number };

/**
 * Every check of a password against an account counts as a guess for that identifier
 * (design §3.1): sign-in, and the current password when changing it. The attempt is recorded
 * before the password is checked, inside a transaction holding an advisory lock on the
 * identifier, so parallel guesses can't slip past the count. Attempts still running count as
 * failures until they succeed.
 */
export async function openPasswordGate(
  db: PrismaClient,
  input: {
    identifier: string;
    clientKey: string;
    blockedAction: AuditAction;
    actorId?: string;
  },
): Promise<PasswordGate> {
  const { identifier, clientKey } = input;
  return db.$transaction(async (tx) => {
    await lockIdentifier(tx, identifier);
    const recent = await tx.loginAttempt.findMany({
      where: {
        kind: "SIGN_IN",
        identifier,
        clientKey,
        succeeded: false,
        createdAt: { gte: new Date(Date.now() - 2 * WINDOW_MS) },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { createdAt: true },
    });
    if (
      blockedUntil(
        recent.map((r) => r.createdAt),
        Date.now(),
      )
    ) {
      // Once per block for this identifier and client, not once per refused attempt.
      await recordAuditCapped(
        tx,
        {
          action: input.blockedAction,
          clientKey,
          detail: identifier,
          actorId: input.actorId,
          targetId: input.actorId,
        },
        { limit: 1, windowMs: WINDOW_MS, sameDetail: true },
      );
      return { blocked: true as const };
    }
    const attempt = await tx.loginAttempt.create({
      data: { kind: "SIGN_IN", identifier, clientKey },
      select: { id: true },
    });
    const everywhere = await tx.loginAttempt.count({
      where: {
        kind: "SIGN_IN",
        identifier,
        succeeded: false,
        createdAt: { gte: new Date(Date.now() - WINDOW_MS) },
        id: { not: attempt.id },
      },
    });
    return { blocked: false as const, attemptId: attempt.id, delay: slowdownMs(everywhere) };
  });
}

type LockDb = Pick<PrismaClient, "$queryRaw">;

/**
 * The identifier's lock. Writers that clear an identifier's attempt rows take it too, so two
 * of them can't deadlock on those rows.
 */
export async function lockIdentifier(tx: LockDb, identifier: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`signin:${identifier}`}))`;
}

/**
 * A correct password: this attempt succeeded and the identifier's failures are cleared.
 * updateMany/deleteMany: a concurrent success may already have cleared this attempt's row.
 */
export async function settleCorrectPassword(
  tx: Pick<PrismaClient, "loginAttempt">,
  identifier: string,
  attemptId: number,
): Promise<void> {
  await tx.loginAttempt.updateMany({ where: { id: attemptId }, data: { succeeded: true } });
  await tx.loginAttempt.deleteMany({
    where: { kind: "SIGN_IN", identifier, succeeded: false, id: { not: attemptId } },
  });
}

/** The server never looked at the password (busy): not a guess. */
export async function withdrawAttempt(db: PrismaClient, attemptId: number): Promise<void> {
  await db.loginAttempt.deleteMany({ where: { id: attemptId } });
}

export const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
