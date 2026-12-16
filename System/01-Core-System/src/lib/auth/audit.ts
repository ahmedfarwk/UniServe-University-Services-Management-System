import type { Prisma, PrismaClient } from "@/generated/prisma/client";

/** Audit actions. Details never contain passwords. */
export type AuditAction =
  | "SIGN_IN_SUCCEEDED"
  | "SIGN_IN_FAILED"
  | "SIGN_IN_BLOCKED"
  | "PASSWORD_REHASHED"
  | "SIGNED_OUT"
  | "REGISTERED"
  | "REGISTER_FAILED"
  | "REGISTER_INVALID"
  | "REGISTER_BLOCKED"
  | "PASSWORD_CHANGED"
  | "PASSWORD_CHANGE_FAILED"
  | "PASSWORD_CHANGE_BLOCKED"
  // Request processing (design §6.1, §6.3).
  | "REQUEST_STATUS_CHANGED"
  | "REQUEST_ASSIGNED"
  // Account management (design §6.7).
  | "ACCOUNT_CREATED"
  | "PASSWORD_RESET"
  | "USER_ACTIVATED"
  | "USER_DEACTIVATED"
  | "ROLE_CHANGED"
  | "LOCKOUT_CLEARED"
  // Service management (US-12, B9).
  | "SERVICE_CREATED"
  | "SERVICE_UPDATED"
  | "SERVICE_ACTIVATED"
  | "SERVICE_DEACTIVATED";

type Db = PrismaClient | Prisma.TransactionClient;

/** Events whose detail is a public label (a service's name), never a secret. */
const LABEL_DETAIL: AuditAction[] = ["SERVICE_CREATED", "SERVICE_UPDATED"];

export async function recordAudit(
  db: Db,
  event: {
    action: AuditAction;
    clientKey: string;
    actorId?: string | null;
    targetId?: string | null;
    detail?: string | null;
  },
): Promise<void> {
  await db.auditEvent.create({
    data: {
      action: event.action,
      clientKey: event.clientKey.slice(0, 64),
      actorId: event.actorId ?? null,
      targetId: event.targetId ?? null,
      // Identifiers only, cut to 64: people sometimes type a password into the username field.
      // Service events hold names an admin typed for everyone to read, kept whole.
      detail: event.detail?.slice(0, LABEL_DETAIL.includes(event.action) ? 400 : 64) ?? null,
    },
  });
}

/**
 * Records an event that anyone, signed in or not, can trigger again and again (a blocked
 * sign-in, an invalid registration form), unless `limit` of them from this client (with this
 * detail too, when `sameDetail`) are already in the last `windowMs`. Audit rows are never
 * deleted, so without the cap one script could fill the disk (security audit A2).
 */
export async function recordAuditCapped(
  db: Db,
  event: Parameters<typeof recordAudit>[1],
  cap: { limit: number; windowMs: number; sameDetail?: boolean },
): Promise<void> {
  const recent = await db.auditEvent.count({
    where: {
      action: event.action,
      clientKey: event.clientKey.slice(0, 64),
      ...(cap.sameDetail ? { detail: event.detail?.slice(0, 64) ?? null } : {}),
      createdAt: { gte: new Date(Date.now() - cap.windowMs) },
    },
  });
  if (recent < cap.limit) await recordAudit(db, event);
}
