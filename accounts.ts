import type { AuditAction } from "@/lib/auth/audit";
import { attemptKeyOf } from "@/lib/auth/input";
import { blockedUntil, WINDOW_MS } from "@/lib/auth/throttle-rules";
import { accountActions, type AccountActions } from "@/lib/authz/account-rules";
import { can, type Role } from "@/lib/authz/capabilities";
import type { Actor } from "@/lib/authz/request-rules";
import { containsText } from "@/lib/search";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

import type { UserSort, UsersParams } from "./users-params";

export const USERS_PAGE_SIZE = 20;

/** One account as the Users page lists it. Never a password hash or a session. */
export type AccountRow = {
  id: string;
  fullName: string;
  role: Role;
  username: string | null;
  studentCode: string | null;
  employeeId: string | null;
  departmentName: string | null;
  isActive: boolean;
  /** A Temporary Password: they choose a new one at their next sign-in. */
  mustChangePassword: boolean;
  /** When the sign-in lockout ends, for the client that is locked out longest; null if none. */
  lockedUntil: Date | null;
  createdAt: Date;
};

export type AccountsPage = {
  rows: AccountRow[];
  total: number;
  page: number;
  pageCount: number;
  /** Matches for everything but the role filter, by role. */
  counts: Record<Role, number>;
  departments: { id: number; name: string }[];
};

const EMPTY: AccountsPage = {
  rows: [],
  total: 0,
  page: 1,
  pageCount: 1,
  counts: { STUDENT: 0, STAFF: 0, ADMIN: 0 },
  departments: [],
};

const ORDER: Record<UserSort, Prisma.UserOrderByWithRelationInput[]> = {
  name: [{ fullName: "asc" }, { id: "asc" }],
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  oldest: [{ createdAt: "asc" }, { id: "asc" }],
};

const ROW_SELECT = {
  id: true,
  fullName: true,
  role: true,
  username: true,
  studentCode: true,
  employeeId: true,
  isActive: true,
  mustChangePassword: true,
  createdAt: true,
  department: { select: { name: true } },
} satisfies Prisma.UserSelect;

/** The acting user, read afresh: only an active admin sees accounts. */
async function activeAdmin(db: PrismaClient, actor: Actor): Promise<boolean> {
  if (!can(actor.role, "manageServicesAndUsers")) return false;
  const user = await db.user.findUnique({
    where: { id: actor.id },
    select: { role: true, isActive: true },
  });
  return user?.role === "ADMIN" && user.isActive;
}

/** When each identifier's sign-in lockout ends (design §3.1), from its recent failures. */
async function lockouts(
  db: PrismaClient,
  identifiers: string[],
  now: Date,
): Promise<Map<string, Date>> {
  const result = new Map<string, Date>();
  if (identifiers.length === 0) return result;
  const failures = await db.loginAttempt.findMany({
    where: {
      kind: "SIGN_IN",
      succeeded: false,
      identifier: { in: identifiers },
      createdAt: { gte: new Date(now.getTime() - 2 * WINDOW_MS), lte: now },
    },
    orderBy: { createdAt: "desc" },
    select: { identifier: true, clientKey: true, createdAt: true },
  });
  const byClient = new Map<string, Date[]>();
  for (const f of failures) {
    const key = `${f.identifier}\u0000${f.clientKey}`;
    byClient.set(key, [...(byClient.get(key) ?? []), f.createdAt]);
  }
  for (const [key, dates] of byClient) {
    const until = blockedUntil(dates, now.getTime());
    const identifier = key.split("\u0000")[0]!;
    const known = result.get(identifier);
    if (until && (!known || until > known)) result.set(identifier, until);
  }
  return result;
}

const identifierOf = attemptKeyOf;

/**
 * Every account (US-15, design §8.1), for an active Admin: search by name, username, student
 * code or employee ID; filters by role, status and Department; three sorts; pages of twenty.
 * Anyone else gets an empty page.
 */
export async function listAccounts(
  db: PrismaClient,
  actor: Actor,
  { query, role, status, departmentId, sort, page }: UsersParams,
  now: Date = new Date(),
): Promise<AccountsPage> {
  if (!(await activeAdmin(db, actor))) return EMPTY;

  const where: Prisma.UserWhereInput[] = [];
  if (query) {
    const text = containsText(query);
    where.push({
      OR: [{ fullName: text }, { username: text }, { studentCode: text }, { employeeId: text }],
    });
  }
  if (status === "active") where.push({ isActive: true });
  if (status === "inactive") where.push({ isActive: false });
  if (status === "temporary") where.push({ mustChangePassword: true });
  if (departmentId) where.push({ departmentId });
  const matching: Prisma.UserWhereInput = { AND: where };
  const filtered: Prisma.UserWhereInput = role === "all" ? matching : { AND: [...where, { role }] };

  const [total, byRole, departments] = await Promise.all([
    db.user.count({ where: filtered }),
    db.user.groupBy({ by: ["role"], where: matching, _count: { _all: true } }),
    db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const users = await db.user.findMany({
    where: filtered,
    orderBy: ORDER[sort],
    skip: (current - 1) * USERS_PAGE_SIZE,
    take: USERS_PAGE_SIZE,
    select: ROW_SELECT,
  });
  const locked = await lockouts(
    db,
    users.map(identifierOf).filter((i): i is string => i !== null),
    now,
  );

  const counts = { ...EMPTY.counts };
  for (const g of byRole) counts[g.role] = g._count._all;
  return {
    rows: users.map(({ department, ...u }) => ({
      ...u,
      departmentName: department?.name ?? null,
      lockedUntil: locked.get(identifierOf(u) ?? "") ?? null,
    })),
    total,
    page: current,
    pageCount,
    counts,
    departments,
  };
}

/** Account events shown on an account's page: who did what to it, and when. */
const ACCOUNT_EVENTS = [
  "ACCOUNT_CREATED",
  "PASSWORD_RESET",
  "PASSWORD_CHANGED",
  "USER_ACTIVATED",
  "USER_DEACTIVATED",
  "ROLE_CHANGED",
  "LOCKOUT_CLEARED",
] as const satisfies readonly AuditAction[];
export type AccountEventAction = (typeof ACCOUNT_EVENTS)[number];

export type AccountDetails = AccountRow & {
  isSelf: boolean;
  /** Open requests assigned to them (staff), which a deactivation or role change unassigns. */
  openRequests: number;
  lastSignIn: Date | null;
  actions: AccountActions;
  history: { action: AccountEventAction; at: Date; actorName: string | null }[];
};

/** One account for an active Admin, or null (anyone else, or an unknown account). */
export async function getAccount(
  db: PrismaClient,
  actor: Actor,
  userId: string,
  now: Date = new Date(),
): Promise<AccountDetails | null> {
  if (userId.length === 0 || userId.length > 64) return null;
  if (!(await activeAdmin(db, actor))) return null;
  const user = await db.user.findUnique({ where: { id: userId }, select: ROW_SELECT });
  if (!user) return null;

  const identifier = identifierOf(user);
  const [openRequests, lastSignIn, events, otherAdmins, locked] = await Promise.all([
    db.serviceRequest.count({
      where: { assignedStaffId: user.id, status: { in: ["PENDING", "IN_PROGRESS"] } },
    }),
    db.auditEvent.findFirst({
      where: { action: "SIGN_IN_SUCCEEDED", targetId: user.id },
      orderBy: { id: "desc" },
      select: { createdAt: true },
    }),
    db.auditEvent.findMany({
      where: { targetId: user.id, action: { in: [...ACCOUNT_EVENTS] } },
      orderBy: { id: "desc" },
      take: 10,
      select: { action: true, createdAt: true, actorId: true },
    }),
    db.user.count({ where: { role: "ADMIN", isActive: true, id: { not: user.id } } }),
    lockouts(db, identifier ? [identifier] : [], now),
  ]);
  const actorIds = [...new Set(events.map((e) => e.actorId).filter((id): id is string => !!id))];
  const actors = await db.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, fullName: true },
  });
  const nameOf = new Map(actors.map((a) => [a.id, a.fullName]));
  const { department, ...rest } = user;

  return {
    ...rest,
    departmentName: department?.name ?? null,
    lockedUntil: locked.get(identifier ?? "") ?? null,
    isSelf: user.id === actor.id,
    openRequests,
    lastSignIn: lastSignIn?.createdAt ?? null,
    actions: accountActions(actor, {
      id: user.id,
      role: user.role,
      isActive: user.isActive,
      isLastActiveAdmin: user.role === "ADMIN" && user.isActive && otherAdmins === 0,
    }),
    history: events.map((e) => ({
      action: e.action as AccountEventAction,
      at: e.createdAt,
      actorName: e.actorId ? (nameOf.get(e.actorId) ?? null) : null,
    })),
  };
}
