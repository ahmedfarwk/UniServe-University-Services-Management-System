import type { PrismaClient, Role } from "@/generated/prisma/client";
import { notify } from "@/features/notifications/notify";
import { recordAudit } from "@/lib/auth/audit";
import { can } from "@/lib/authz/capabilities";
import { canAssign, canBeAssigned, canViewRequest, type Actor } from "@/lib/authz/request-rules";

import { lockActor, lockRequestFacts } from "./locks";
import { REQUEST_NUMBER } from "./request-details";

/** A second press of the same button this soon is the same assignment, not a conflict. */
export const ASSIGN_REPEAT_WINDOW_MS = 2 * 60 * 1000;

const TRANSACTION_LIMITS = { maxWait: 10_000, timeout: 15_000 };

export type AssignResult =
  | { ok: true; duplicate: boolean }
  | { ok: false; reason: "invalid"; error: string }
  | { ok: false; reason: "notFound" }
  | { ok: false; reason: "notAllowed" }
  /** Someone assigned or reassigned it since the page loaded. */
  | { ok: false; reason: "conflict" };

/**
 * Assigns or reassigns a Request (US-14, SFR-15, design §6.3) in one transaction: the assignee,
 * its timeline row, the Notifications (the new assignee and the student, §6.6) and an audit
 * event are written together.
 *
 * - The admin and the request are re-read under locks; only an active Admin assigns, and only
 *   a Pending or In Progress request (lib/authz).
 * - The chosen person is locked and re-read too: only an active Staff Member of the request's
 *   own Department can be given it. The database checks the same again.
 * - `expectedAssigneeId` is who the page showed (null for nobody). If that changed since, the
 *   result is a conflict, unless this admin just made this very assignment (a double click).
 */
export async function assignRequestTo(
  db: PrismaClient,
  input: {
    actor: Actor;
    requestNumber: string;
    staffId: string;
    expectedAssigneeId: string | null;
    clientKey: string;
  },
  beforeWrite: () => Promise<void> = async () => undefined,
): Promise<AssignResult> {
  if (!REQUEST_NUMBER.test(input.requestNumber)) return { ok: false, reason: "notFound" };

  return db.$transaction(async (tx) => {
    const actor = await lockActor(tx, input.actor.id);
    if (!actor) return { ok: false, reason: "notAllowed" } as const;

    const request = await lockRequestFacts(tx, input.requestNumber);
    if (!request || !canViewRequest(actor, request)) {
      return { ok: false, reason: "notFound" } as const;
    }
    if (!canAssign(actor, request)) return { ok: false, reason: "notAllowed" } as const;

    if (request.assignedStaffId !== input.expectedAssigneeId) {
      if (request.assignedStaffId === input.staffId) {
        const same = await tx.requestStatusHistory.findFirst({
          where: {
            requestId: request.id,
            kind: "ASSIGNED",
            assignedToId: input.staffId,
            changedById: actor.id,
            changedAt: { gte: new Date(Date.now() - ASSIGN_REPEAT_WINDOW_MS) },
          },
          select: { id: true },
        });
        if (same) return { ok: true, duplicate: true } as const;
      }
      return { ok: false, reason: "conflict" } as const;
    }
    if (request.assignedStaffId === input.staffId) {
      return { ok: false, reason: "invalid", error: "It’s already assigned to them." } as const;
    }

    // FOR SHARE: a deactivation or role change of the chosen person waits for this transaction.
    const [candidate] = await tx.$queryRaw<
      { id: string; fullName: string; role: Role; isActive: boolean; departmentId: number | null }[]
    >`SELECT "id", "fullName", "role", "isActive", "departmentId"
      FROM "User" WHERE "id" = ${input.staffId} FOR SHARE`;
    if (!candidate || !canBeAssigned(candidate, request)) {
      const department = await tx.department.findUniqueOrThrow({
        where: { id: request.departmentId },
        select: { name: true },
      });
      return {
        ok: false,
        reason: "invalid",
        error: `Choose an active staff member of ${department.name}.`,
      } as const;
    }

    await beforeWrite();

    const { count } = await tx.serviceRequest.updateMany({
      where: { id: request.id, status: request.status, assignedStaffId: request.assignedStaffId },
      data: { assignedStaffId: candidate.id },
    });
    if (count !== 1) return { ok: false, reason: "conflict" } as const;

    await tx.requestStatusHistory.create({
      data: {
        requestId: request.id,
        kind: "ASSIGNED",
        assignedToId: candidate.id,
        changedById: actor.id,
      },
    });

    // Recipients (design §6.6): the newly assigned Staff Member and the Student.
    const about = `${input.requestNumber}: “${request.title}”`;
    await notify(tx, {
      userId: candidate.id,
      requestId: request.id,
      message: `${actor.fullName} assigned you ${about}.`,
    });
    await notify(tx, {
      userId: request.studentId,
      requestId: request.id,
      message: `Your request ${about} was assigned to ${candidate.fullName}.`,
    });

    await recordAudit(tx, {
      action: "REQUEST_ASSIGNED",
      clientKey: input.clientKey,
      actorId: actor.id,
      targetId: candidate.id,
      detail: `${input.requestNumber} >${candidate.id}`,
    });
    return { ok: true, duplicate: false } as const;
  }, TRANSACTION_LIMITS);
}

export type AssignableStaff = { id: string; fullName: string; openRequests: number };

/**
 * Who an admin may give this Request to: the active Staff Members of its Department, by name,
 * each with how many open Requests they hold now. Anyone else gets an empty list.
 */
export async function assignableStaff(
  db: PrismaClient,
  actor: Actor,
  requestNumber: string,
): Promise<AssignableStaff[]> {
  if (!can(actor.role, "assignRequests") || !REQUEST_NUMBER.test(requestNumber)) return [];
  const request = await db.serviceRequest.findUnique({
    where: { requestNumber },
    select: { service: { select: { category: { select: { departmentId: true } } } } },
  });
  if (!request) return [];
  const staff = await db.user.findMany({
    where: {
      role: "STAFF",
      isActive: true,
      departmentId: request.service.category.departmentId,
    },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
    select: {
      id: true,
      fullName: true,
      _count: {
        select: { assignedRequests: { where: { status: { in: ["PENDING", "IN_PROGRESS"] } } } },
      },
    },
  });
  return staff.map((s) => ({
    id: s.id,
    fullName: s.fullName,
    openRequests: s._count.assignedRequests,
  }));
}
