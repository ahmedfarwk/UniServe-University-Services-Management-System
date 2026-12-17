import { Prisma, type PrismaClient } from "@/generated/prisma/client";

import { validateRequestInput, type RequestField, type RequestInput } from "./request-input";

/** The same request sent again within this time returns the first one instead of a copy. */
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

/**
 * One student's submissions wait their turn on a lock, so allow longer than Prisma's 5-second
 * default before giving up: a burst of clicks should resolve, not fail.
 */
const TRANSACTION_LIMITS = { maxWait: 10_000, timeout: 15_000 };

export type CreateRequestResult =
  | { ok: true; requestNumber: string; duplicate: boolean }
  | { ok: false; reason: "invalid"; fieldErrors: Partial<Record<RequestField, string>> }
  | { ok: false; reason: "unavailable" }
  | { ok: false; reason: "notAllowed" }
  /** Request numbers run out after REQ-YYYY-999999 (one global sequence, never reused). */
  | { ok: false; reason: "numbersExhausted" };

/**
 * Submit a Request (US-04; design §6.1 to §6.3). One transaction writes the Request and its
 * first timeline row. The Request Number comes from PostgreSQL's sequence; the Department is
 * derived from the Service, never stored; nobody is notified (design §6.6: the student made it,
 * and nobody is assigned yet).
 *
 * Each student's submissions take turns on an advisory lock, so a double click, a resend or
 * two tabs can't create the same request twice.
 */
export async function createRequest(
  db: PrismaClient,
  input: RequestInput & { studentId: string; serviceId: number },
  /** For tests: runs after every check and before the insert, to hold a race open there. */
  beforeWrite: () => Promise<void> = async () => {},
): Promise<CreateRequestResult> {
  try {
    return await insertRequest(db, input, beforeWrite);
  } catch (error) {
    // The whole transaction rolled back: nothing was written.
    if (isNumbersExhausted(error)) return { ok: false, reason: "numbersExhausted" };
    throw error;
  }
}

/** PostgreSQL's "sequence reached its maximum" (2200H) from the request number sequence. */
function isNumbersExhausted(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const cause = (error.meta as { driverAdapterError?: { cause?: Record<string, unknown> } })
    ?.driverAdapterError?.cause;
  return (
    cause?.originalCode === "2200H" &&
    String(cause.originalMessage ?? "").includes("request_number_seq")
  );
}

function insertRequest(
  db: PrismaClient,
  input: RequestInput & { studentId: string; serviceId: number },
  beforeWrite: () => Promise<void>,
): Promise<CreateRequestResult> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`request:${input.studentId}`}))`;

    // Row locks keep the student and the service as they are until this request is written.
    // The student's university record must still be active too (an admin can close it).
    const [student] = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT (u."role" = 'STUDENT' AND u."isActive" AND r."isActive") AS ok
      FROM "User" u JOIN "StudentRecord" r ON r."studentCode" = u."studentCode"
      WHERE u."id" = ${input.studentId} FOR SHARE`;
    if (!student?.ok) return { ok: false, reason: "notAllowed" } as const;

    const [service] = await tx.$queryRaw<{ isActive: boolean; requiresLocation: boolean }[]>`
      SELECT "isActive", "requiresLocation" FROM "Service"
      WHERE "id" = ${input.serviceId} FOR SHARE`;
    if (!service?.isActive) return { ok: false, reason: "unavailable" } as const;

    const checked = validateRequestInput(input, service.requiresLocation);
    if (!checked.ok)
      return { ok: false, reason: "invalid", fieldErrors: checked.fieldErrors } as const;
    const { title, description, location } = checked.value;

    const earlier = await tx.serviceRequest.findFirst({
      where: {
        studentId: input.studentId,
        serviceId: input.serviceId,
        title,
        description,
        location,
        // Only a request still waiting counts: once it was rejected, sending again is new.
        status: "PENDING",
        createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
      },
      orderBy: { createdAt: "desc" },
      select: { requestNumber: true },
    });
    if (earlier)
      return { ok: true, requestNumber: earlier.requestNumber, duplicate: true } as const;

    await beforeWrite();

    const request = await tx.serviceRequest.create({
      data: {
        title,
        description,
        location,
        studentId: input.studentId,
        serviceId: input.serviceId,
      },
      select: { id: true, requestNumber: true },
    });
    await tx.requestStatusHistory.create({
      data: {
        requestId: request.id,
        kind: "CREATED",
        oldStatus: null,
        newStatus: "PENDING",
        changedById: input.studentId,
      },
    });
    return { ok: true, requestNumber: request.requestNumber, duplicate: false } as const;
  }, TRANSACTION_LIMITS);
}
