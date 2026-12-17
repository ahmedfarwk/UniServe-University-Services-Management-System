import type { Prisma, RequestStatus, Role } from "@/generated/prisma/client";
import type { Actor, RequestFacts } from "@/lib/authz/request-rules";

type Tx = Prisma.TransactionClient;

export type LockedActor = Actor & { fullName: string };

/**
 * Re-reads the acting user under a share lock, at the start of a transaction that changes a
 * Request. Returns null if the account is inactive, or is a student whose university record
 * is closed. The role and department come from the database, not from the page or session,
 * and the lock holds them until the transaction ends (a deactivation waits for it).
 */
export async function lockActor(tx: Tx, userId: string): Promise<LockedActor | null> {
  const [user] = await tx.$queryRaw<
    {
      id: string;
      role: Role;
      departmentId: number | null;
      isActive: boolean;
      fullName: string;
      studentCode: string | null;
    }[]
  >`SELECT "id", "role", "departmentId", "isActive", "fullName", "studentCode"
    FROM "User" WHERE "id" = ${userId} FOR SHARE`;
  if (!user?.isActive) return null;
  if (user.role === "STUDENT") {
    const [record] = await tx.$queryRaw<{ isActive: boolean }[]>`
      SELECT "isActive" FROM "StudentRecord" WHERE "studentCode" = ${user.studentCode} FOR SHARE`;
    if (!record?.isActive) return null;
  }
  return {
    id: user.id,
    role: user.role,
    departmentId: user.departmentId,
    fullName: user.fullName,
  };
}

/**
 * The acting admin, read again under lock at the start of a management transaction (accounts,
 * services): still an active admin, and not on a temporary password (another admin may have
 * reset it since their page loaded, which also ended their sessions).
 */
export async function lockAdmin(tx: Tx, actor: Actor): Promise<LockedActor | null> {
  const locked = await lockActor(tx, actor.id);
  if (locked?.role !== "ADMIN") return null;
  const [row] = await tx.$queryRaw<{ mustChangePassword: boolean }[]>`
    SELECT "mustChangePassword" FROM "User" WHERE "id" = ${actor.id}`;
  return row && !row.mustChangePassword ? locked : null;
}

export type LockedRequest = RequestFacts & { id: number; title: string };

/**
 * Locks a Request row and reads the facts the rules need, its Department derived through
 * service → category (design §6.3). FOR NO KEY UPDATE: comments, status changes and
 * reassignments of one request take turns, while inserts that only reference it don't wait.
 */
export async function lockRequestFacts(
  tx: Tx,
  requestNumber: string,
): Promise<LockedRequest | null> {
  const [row] = await tx.$queryRaw<
    {
      id: number;
      title: string;
      status: RequestStatus;
      studentId: string;
      assignedStaffId: string | null;
      departmentId: number;
    }[]
  >`SELECT r."id", r."title", r."status", r."studentId", r."assignedStaffId", c."departmentId"
    FROM "ServiceRequest" r
    JOIN "Service" s ON s."id" = r."serviceId"
    JOIN "ServiceCategory" c ON c."id" = s."categoryId"
    WHERE r."requestNumber" = ${requestNumber}
    FOR NO KEY UPDATE OF r`;
  return row ?? null;
}
