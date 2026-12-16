import type { PrismaClient, Role } from "@/generated/prisma/client";

import { generateSessionToken, hashSessionToken, isWellFormedToken } from "./token";

/** Sessions last a fixed 7 days with no sliding renewal (design §3.1). */
export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

/** The signed-in user as every page and action sees it, always read fresh from the database. */
export type AuthUser = {
  id: string;
  sessionId: string;
  fullName: string;
  role: Role;
  studentCode: string | null;
  username: string | null;
  departmentId: number | null;
  mustChangePassword: boolean;
};

type SessionDb = Pick<PrismaClient, "session">;

export async function createSession(
  db: SessionDb,
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await db.session.create({ data: { id: hashSessionToken(token), userId, expiresAt } });
  return { token, expiresAt };
}

/** One indexed lookup: session → user (→ student record). Returns null when signed out. */
export async function validateSession(
  db: SessionDb,
  token: string | undefined,
): Promise<AuthUser | null> {
  if (!isWellFormedToken(token)) return null;
  const id = hashSessionToken(token);
  const session = await db.session.findUnique({
    where: { id },
    include: { user: { include: { studentRecord: { select: { isActive: true } } } } },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await db.session.deleteMany({ where: { id } });
    return null;
  }
  const { user } = session;
  if (!user.isActive) return null;
  if (user.role === "STUDENT" && !user.studentRecord?.isActive) return null;
  return {
    id: user.id,
    sessionId: id,
    fullName: user.fullName,
    role: user.role,
    studentCode: user.studentCode,
    username: user.username,
    departmentId: user.departmentId,
    mustChangePassword: user.mustChangePassword,
  };
}

export async function revokeSession(db: SessionDb, token: string | undefined): Promise<void> {
  if (!isWellFormedToken(token)) return;
  await db.session.deleteMany({ where: { id: hashSessionToken(token) } });
}

/** Ends every session of a user: password reset, deactivation, role change. */
export async function revokeUserSessions(db: SessionDb, userId: string): Promise<void> {
  await db.session.deleteMany({ where: { userId } });
}

/**
 * Whether a student's university record is open, read under a share lock so a record being
 * closed right now is waited for and read as it is after. Call it in the transaction that
 * creates the student's session: the database refuses that session anyway if the record is
 * closed (SFR-20), and this lets the caller answer plainly instead of failing.
 */
export async function studentRecordOpen(
  tx: Pick<PrismaClient, "$queryRaw">,
  studentCode: string,
): Promise<{ open: boolean; fullName: string | null }> {
  const [row] = await tx.$queryRaw<{ isActive: boolean; fullName: string }[]>`
    SELECT "isActive", "fullName" FROM "StudentRecord" WHERE "studentCode" = ${studentCode} FOR SHARE`;
  return { open: row?.isActive === true, fullName: row?.fullName ?? null };
}
