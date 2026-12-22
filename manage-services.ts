import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { recordAudit } from "@/lib/auth/audit";
import type { Actor } from "@/lib/authz/request-rules";
import { serviceActions } from "@/lib/authz/service-rules";
import { lockAdmin } from "@/features/requests/locks";

import {
  NO_CATEGORY,
  validateService,
  type ServiceField,
  type ServiceInput,
} from "./service-input";

type Tx = Prisma.TransactionClient;

/**
 * Service management (US-12, design §5). Every operation:
 * - re-reads the acting admin under a lock inside the transaction (lockAdmin), so a role
 *   change, deactivation or password reset since their page loaded stops it;
 * - locks the service FOR UPDATE, which waits for any request being sent for it (that takes
 *   the service FOR SHARE) and makes later ones wait, so "has requests" and "is active" can't
 *   change under the decision;
 * - checks the shared rules (lib/authz/service-rules.ts) against facts read there, never
 *   against the page, and writes the change with its audit event in one transaction.
 * Services are never deleted; deactivation is how one is retired, and its requests stay.
 */

export type ServiceRefusal = "notAllowed" | "notFound";
type Invalid = { ok: false; reason: "invalid"; fieldErrors: Partial<Record<ServiceField, string>> };

const NAME_TAKEN = "Another service in this category already has this name.";
const NAME_TAKEN_INACTIVE =
  "A deactivated service in this category has this name. Activate it instead of creating another.";
const CATEGORY_FIXED =
  "This service has requests, so its category can’t change: they would move to another department. Create a new service in the other category instead.";

/** Wait a little longer than Prisma's default for a request being sent to finish. */
const LIMITS = { maxWait: 10_000, timeout: 15_000 };

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

async function categoryExists(tx: Tx | PrismaClient, categoryId: number): Promise<boolean> {
  return (await tx.serviceCategory.count({ where: { id: categoryId } })) === 1;
}

/**
 * Another service in the category with this name in any letter case, as the database's own
 * unique index compares them; null if there is none.
 */
async function nameClash(
  tx: Tx | PrismaClient,
  service: Pick<ServiceInput, "name" | "categoryId">,
  exceptId: number | null,
): Promise<Invalid | null> {
  const [clash] = await tx.$queryRaw<{ isActive: boolean }[]>`
    SELECT "isActive" FROM "Service"
    WHERE "categoryId" = ${service.categoryId} AND lower("name") = lower(${service.name})
      AND "id" <> ${exceptId ?? 0}
    LIMIT 1`;
  if (!clash) return null;
  return {
    ok: false,
    reason: "invalid",
    fieldErrors: { name: clash.isActive ? NAME_TAKEN : NAME_TAKEN_INACTIVE },
  };
}

type Locked = {
  id: number;
  name: string;
  description: string;
  categoryId: number;
  requiresLocation: boolean;
  isActive: boolean;
  updatedAt: Date;
};

async function lockService(tx: Tx, serviceId: number): Promise<Locked | null> {
  if (!Number.isSafeInteger(serviceId) || serviceId < 1) return null;
  const [row] = await tx.$queryRaw<Locked[]>`
    SELECT "id", "name", "description", "categoryId", "requiresLocation", "isActive", "updatedAt"
    FROM "Service" WHERE "id" = ${serviceId} FOR UPDATE`;
  return row ?? null;
}

async function requestCounts(tx: Tx, serviceId: number) {
  const [row] = await tx.$queryRaw<{ total: number; open: number }[]>`
    SELECT count(*)::int AS "total",
           count(*) FILTER (WHERE "status" IN ('PENDING', 'IN_PROGRESS'))::int AS "open"
    FROM "ServiceRequest" WHERE "serviceId" = ${serviceId}`;
  return row ?? { total: 0, open: 0 };
}

// ---------------------------------------------------------------- creating

export type CreateServiceResult =
  { ok: true; id: number } | Invalid | { ok: false; reason: "notAllowed" };

export async function createService(
  db: PrismaClient,
  input: { actor: Actor; input: Parameters<typeof validateService>[0]; clientKey: string },
): Promise<CreateServiceResult> {
  if (input.actor.role !== "ADMIN") return { ok: false, reason: "notAllowed" };
  const checked = validateService(input.input);
  if (!checked.ok) return { ok: false, reason: "invalid", fieldErrors: checked.fieldErrors };
  const service = checked.value;

  try {
    return await db.$transaction(async (tx): Promise<CreateServiceResult> => {
      const admin = await lockAdmin(tx, input.actor);
      if (!admin) return { ok: false, reason: "notAllowed" };
      if (!(await categoryExists(tx, service.categoryId))) {
        return { ok: false, reason: "invalid", fieldErrors: { categoryId: NO_CATEGORY } };
      }
      const clash = await nameClash(tx, service, null);
      if (clash) return clash;
      const created = await tx.service.create({ data: service, select: { id: true } });
      await recordAudit(tx, {
        action: "SERVICE_CREATED",
        clientKey: input.clientKey,
        actorId: admin.id,
        targetId: String(created.id),
        detail: service.name,
      });
      return { ok: true, id: created.id };
    }, LIMITS);
  } catch (error) {
    // Another admin created the name between the check and the insert.
    if (isUniqueViolation(error)) {
      const clash = await nameClash(db, service, null);
      if (clash) return clash;
    }
    throw error;
  }
}

// ---------------------------------------------------------------- editing

export type UpdateServiceResult =
  | { ok: true; changed: ServiceField[] }
  | Invalid
  | { ok: false; reason: ServiceRefusal }
  /** Someone changed the service since the page loaded. */
  | { ok: false; reason: "stale" };

/** What the audit event says changed, in the form's order. */
const CHANGE_WORDS: Record<ServiceField, string> = {
  name: "name",
  description: "description",
  categoryId: "category",
  requiresLocation: "location",
};

/**
 * Which fields changed, in the form's order, with the old name and category, so the log
 * still says which service an event was about after a rename or a move: "name (was “Lab
 * booking”), description, category (was “Rentals”)".
 */
async function changeDetail(
  tx: Tx,
  changed: ServiceField[],
  before: { name: string; categoryId: number },
): Promise<string> {
  const parts: string[] = [];
  for (const field of changed) {
    if (field === "name") parts.push(`name (was “${before.name}”)`);
    else if (field === "categoryId") {
      const category = await tx.serviceCategory.findUnique({
        where: { id: before.categoryId },
        select: { name: true },
      });
      parts.push(category ? `category (was “${category.name}”)` : "category");
    } else parts.push(CHANGE_WORDS[field]);
  }
  return parts.join(", ");
}

/**
 * Name, description, category and whether a location is needed. `version` is the service's
 * last change as the page saw it: an edit made on an older page is refused, never merged.
 * A request keeps its own title, description and location; it shows the service's current
 * name, and the audit log keeps what changed and who changed it.
 */
export async function updateService(
  db: PrismaClient,
  input: {
    actor: Actor;
    serviceId: number;
    version: string;
    input: Parameters<typeof validateService>[0];
    clientKey: string;
  },
  /** For tests: runs after every check and before the write, to hold a race open there. */
  beforeWrite: () => Promise<void> = async () => undefined,
): Promise<UpdateServiceResult> {
  if (input.actor.role !== "ADMIN") return { ok: false, reason: "notAllowed" };
  const checked = validateService(input.input);
  if (!checked.ok) return { ok: false, reason: "invalid", fieldErrors: checked.fieldErrors };
  const next = checked.value;
  const seen = new Date(input.version);

  try {
    return await db.$transaction(async (tx): Promise<UpdateServiceResult> => {
      const admin = await lockAdmin(tx, input.actor);
      if (!admin) return { ok: false, reason: "notAllowed" };
      const current = await lockService(tx, input.serviceId);
      if (!current) return { ok: false, reason: "notFound" };
      if (Number.isNaN(seen.getTime()) || current.updatedAt.getTime() !== seen.getTime()) {
        return { ok: false, reason: "stale" };
      }
      const counts = await requestCounts(tx, current.id);
      const allowed = serviceActions(admin, {
        isActive: current.isActive,
        requestCount: counts.total,
      });
      if (!allowed.edit) return { ok: false, reason: "notAllowed" };

      const changed = (Object.keys(CHANGE_WORDS) as ServiceField[]).filter(
        (field) => next[field] !== current[field],
      );
      if (changed.length === 0) return { ok: true, changed };
      if (changed.includes("categoryId")) {
        if (!allowed.changeCategory) {
          return { ok: false, reason: "invalid", fieldErrors: { categoryId: CATEGORY_FIXED } };
        }
        if (!(await categoryExists(tx, next.categoryId))) {
          return { ok: false, reason: "invalid", fieldErrors: { categoryId: NO_CATEGORY } };
        }
      }
      const clash = await nameClash(tx, next, current.id);
      if (clash) return clash;

      await beforeWrite();
      await tx.service.update({ where: { id: current.id }, data: next });
      await recordAudit(tx, {
        action: "SERVICE_UPDATED",
        clientKey: input.clientKey,
        actorId: admin.id,
        targetId: String(current.id),
        detail: await changeDetail(tx, changed, current),
      });
      return { ok: true, changed };
    }, LIMITS);
  } catch (error) {
    if (isUniqueViolation(error)) {
      const clash = await nameClash(db, next, input.serviceId);
      if (clash) return clash;
    }
    throw error;
  }
}

// ---------------------------------------------------------------- activation

export type SetServiceActiveResult =
  { ok: true; openRequests: number } | { ok: false; reason: ServiceRefusal | "unchanged" };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Takes a service out of the student catalogue, or puts it back. A deactivated service takes
 * no new requests (the database refuses them too); its existing requests stay where they are,
 * visible and workable to the end. `openRequests` is how many were still open.
 */
export async function setServiceActive(
  db: PrismaClient,
  input: { actor: Actor; serviceId: number; active: boolean; clientKey: string },
  /** For tests: runs after every check and before the write, to hold a race open there. */
  beforeWrite: () => Promise<void> = async () => undefined,
): Promise<SetServiceActiveResult> {
  if (input.actor.role !== "ADMIN") return { ok: false, reason: "notAllowed" };
  return db.$transaction(async (tx): Promise<SetServiceActiveResult> => {
    const admin = await lockAdmin(tx, input.actor);
    if (!admin) return { ok: false, reason: "notAllowed" };
    const current = await lockService(tx, input.serviceId);
    if (!current) return { ok: false, reason: "notFound" };
    const counts = await requestCounts(tx, current.id);
    const allowed = serviceActions(admin, {
      isActive: current.isActive,
      requestCount: counts.total,
    });
    if (!(input.active ? allowed.activate : allowed.deactivate)) {
      return { ok: false, reason: current.isActive === input.active ? "unchanged" : "notAllowed" };
    }
    await beforeWrite();
    await tx.service.update({ where: { id: current.id }, data: { isActive: input.active } });
    await recordAudit(tx, {
      action: input.active ? "SERVICE_ACTIVATED" : "SERVICE_DEACTIVATED",
      clientKey: input.clientKey,
      actorId: admin.id,
      targetId: String(current.id),
      detail: input.active ? null : plural(counts.open, "open request"),
    });
    return { ok: true, openRequests: counts.open };
  }, LIMITS);
}
