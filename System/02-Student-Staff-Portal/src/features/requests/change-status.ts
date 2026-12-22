import type { PrismaClient } from "@/generated/prisma/client";
import { notify } from "@/features/notifications/notify";
import { recordAudit } from "@/lib/auth/audit";
import { canChangeStatus, canViewRequest, type Actor } from "@/lib/authz/request-rules";
import type { RequestStatus } from "@/lib/domain/status";

import { lockActor, lockRequestFacts } from "./locks";
import { REQUEST_NUMBER } from "./request-details";
import { validateRejectionReason } from "./rejection-reason";

/** A second press of the same button this soon is the same change, not a conflict. */
export const STATUS_REPEAT_WINDOW_MS = 2 * 60 * 1000;

const TRANSACTION_LIMITS = { maxWait: 10_000, timeout: 15_000 };

export {
  REJECTION_REASON_MAX,
  REJECTION_REASON_MIN,
  validateRejectionReason,
} from "./rejection-reason";

export type ChangeStatusResult =
  | { ok: true; duplicate: boolean }
  | { ok: false; reason: "invalid"; error: string }
  | { ok: false; reason: "notFound" }
  | { ok: false; reason: "notAllowed" }
  /** Someone changed it since the page loaded: reload to see the latest version. */
  | { ok: false; reason: "conflict" };

const STATUS_WORDS: Record<RequestStatus, string> = {
  PENDING: "pending",
  IN_PROGRESS: "in progress",
  COMPLETED: "completed",
  REJECTED: "rejected",
};

/** The student's notification text for a status change. */
function studentMessage(
  to: RequestStatus,
  actor: { role: string; fullName: string },
  about: string,
): string {
  let message = `Your request ${about} was rejected. Open it to read why.`;
  if (to === "COMPLETED") message = `Your request ${about} was completed.`;
  if (to === "IN_PROGRESS") {
    message =
      actor.role === "ADMIN"
        ? `Your request ${about} is now in progress.`
        : `${actor.fullName} started work on your request ${about}.`;
  }
  return message;
}

/**
 * Changes a Request's status (US-09, US-10, SFR-11, SFR-12, design §6.1) in one transaction:
 * the request, its timeline row, the Notifications and an audit event are written together.
 *
 * - `expected` is the status the user saw. If the request moved on since, nothing changes and
 *   the result is a conflict, unless this very user just made this very change (a double
 *   click), which is reported as done.
 * - The author and the request are re-read under locks; who may make which move comes from
 *   lib/authz (the assigned staff member, in their department, or an admin), and the move
 *   itself from the lifecycle in lib/domain/status. The database checks the lifecycle again.
 * - The update also requires the status and assignee that were checked (design §6.1).
 */
export async function changeRequestStatus(
  db: PrismaClient,
  input: {
    actor: Actor;
    requestNumber: string;
    expected: RequestStatus;
    to: RequestStatus;
    reason?: string;
    clientKey: string;
  },
  beforeWrite: () => Promise<void> = async () => undefined,
): Promise<ChangeStatusResult> {
  if (!REQUEST_NUMBER.test(input.requestNumber)) return { ok: false, reason: "notFound" };

  return db.$transaction(async (tx) => {
    const actor = await lockActor(tx, input.actor.id);
    if (!actor) return { ok: false, reason: "notAllowed" } as const;

    const request = await lockRequestFacts(tx, input.requestNumber);
    if (!request || !canViewRequest(actor, request)) {
      return { ok: false, reason: "notFound" } as const;
    }

    if (request.status !== input.expected) {
      if (request.status === input.to) {
        const same = await tx.requestStatusHistory.findFirst({
          where: {
            requestId: request.id,
            kind: "STATUS_CHANGED",
            oldStatus: input.expected,
            newStatus: input.to,
            changedById: actor.id,
            changedAt: { gte: new Date(Date.now() - STATUS_REPEAT_WINDOW_MS) },
          },
          select: { id: true },
        });
        if (same) return { ok: true, duplicate: true } as const;
      }
      return { ok: false, reason: "conflict" } as const;
    }
    if (!canChangeStatus(actor, request, input.to)) {
      return { ok: false, reason: "notAllowed" } as const;
    }

    let reason: string | null = null;
    if (input.to === "REJECTED") {
      const checked = validateRejectionReason(input.reason ?? "");
      if (!checked.ok) return { ok: false, reason: "invalid", error: checked.error } as const;
      reason = checked.value;
    }

    await beforeWrite();

    const { count } = await tx.serviceRequest.updateMany({
      where: {
        id: request.id,
        status: input.expected,
        assignedStaffId: request.assignedStaffId,
      },
      data: { status: input.to, ...(reason ? { rejectionReason: reason } : {}) },
    });
    if (count !== 1) return { ok: false, reason: "conflict" } as const;

    await tx.requestStatusHistory.create({
      data: {
        requestId: request.id,
        kind: "STATUS_CHANGED",
        oldStatus: input.expected,
        newStatus: input.to,
        changedById: actor.id,
        note: reason,
      },
    });

    // Recipients (design §6.6): the student, and the assigned staff member when an admin made
    // the change. Nobody is told about their own action.
    const about = `${input.requestNumber}: “${request.title}”`;
    const toStudent = studentMessage(input.to, actor, about);
    if (request.studentId !== actor.id) {
      await notify(tx, { userId: request.studentId, requestId: request.id, message: toStudent });
    }
    if (actor.role === "ADMIN" && request.assignedStaffId && request.assignedStaffId !== actor.id) {
      await notify(tx, {
        userId: request.assignedStaffId,
        requestId: request.id,
        message: `${actor.fullName} marked ${about} as ${STATUS_WORDS[input.to]}.`,
      });
    }

    await recordAudit(tx, {
      action: "REQUEST_STATUS_CHANGED",
      clientKey: input.clientKey,
      actorId: actor.id,
      targetId: request.studentId,
      detail: `${input.requestNumber} ${input.expected}>${input.to}`,
    });
    return { ok: true, duplicate: false } as const;
  }, TRANSACTION_LIMITS);
}
