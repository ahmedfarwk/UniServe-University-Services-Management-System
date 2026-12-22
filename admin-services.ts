import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { AuditAction } from "@/lib/auth/audit";
import { can } from "@/lib/authz/capabilities";
import type { Actor } from "@/lib/authz/request-rules";
import { serviceActions, type ServiceActions } from "@/lib/authz/service-rules";
import { containsText } from "@/lib/search";

import type { ServiceSort, ServicesParams } from "./services-params";

export const SERVICES_PAGE_SIZE = 20;

/** One service as the admin's Services page lists it: inactive ones too. */
export type ServiceRow = {
  id: number;
  name: string;
  description: string;
  categoryName: string;
  departmentName: string;
  isActive: boolean;
  requiresLocation: boolean;
  /** Pending and In progress. */
  openRequests: number;
  totalRequests: number;
  updatedAt: Date;
};

export type CategoryOption = {
  id: number;
  name: string;
  departmentId: number;
  departmentName: string;
};

export type ServicesPage = {
  rows: ServiceRow[];
  total: number;
  page: number;
  pageCount: number;
  /** Matches for everything but the status filter, by status. */
  counts: { all: number; active: number; inactive: number };
  categories: { id: number; name: string; departmentName: string }[];
  departments: { id: number; name: string }[];
};

const ORDER: Record<ServiceSort, Prisma.ServiceOrderByWithRelationInput[]> = {
  name: [{ name: "asc" }, { id: "asc" }],
  requests: [{ requests: { _count: "desc" } }, { name: "asc" }, { id: "asc" }],
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  updated: [{ updatedAt: "desc" }, { id: "desc" }],
};

const OPEN = ["PENDING", "IN_PROGRESS"] as const;

/** Every category with its department, ordered by department then name, for selects. */
export async function categoryOptions(db: PrismaClient): Promise<CategoryOption[]> {
  const categories = await db.serviceCategory.findMany({
    orderBy: [{ department: { name: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, department: { select: { id: true, name: true } } },
  });
  return categories.map((c) => ({
    id: c.id,
    name: c.name,
    departmentId: c.department.id,
    departmentName: c.department.name,
  }));
}

/** Open and total requests for each of these services. */
async function requestFigures(db: PrismaClient, ids: number[]) {
  const [all, open] = await Promise.all([
    db.serviceRequest.groupBy({
      by: ["serviceId"],
      where: { serviceId: { in: ids } },
      _count: true,
    }),
    db.serviceRequest.groupBy({
      by: ["serviceId"],
      where: { serviceId: { in: ids }, status: { in: [...OPEN] } },
      _count: true,
    }),
  ]);
  const total = new Map(all.map((g) => [g.serviceId, g._count]));
  const openCount = new Map(open.map((g) => [g.serviceId, g._count]));
  return (id: number) => ({ total: total.get(id) ?? 0, open: openCount.get(id) ?? 0 });
}

/**
 * The Services page (US-12, design §8.1): every service, inactive ones included, searched by
 * name, description, category or department, filtered and sorted, 20 to a page. The caller
 * has checked the capability (the page calls requireCapability first).
 */
export async function listServices(
  db: PrismaClient,
  params: ServicesParams,
): Promise<ServicesPage> {
  const query = params.query;
  const scope: Prisma.ServiceWhereInput = {
    ...(query
      ? {
          OR: [
            { name: containsText(query) },
            { description: containsText(query) },
            { category: { name: containsText(query) } },
            { category: { department: { name: containsText(query) } } },
          ],
        }
      : {}),
    ...(params.categoryId ? { categoryId: params.categoryId } : {}),
    ...(params.departmentId ? { category: { departmentId: params.departmentId } } : {}),
  };
  const where: Prisma.ServiceWhereInput =
    params.status === "all" ? scope : { AND: [scope, { isActive: params.status === "active" }] };

  const [byStatus, categories, departments] = await Promise.all([
    db.service.groupBy({ by: ["isActive"], where: scope, _count: true }),
    categoryOptions(db),
    db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const active = byStatus.find((g) => g.isActive)?._count ?? 0;
  const inactive = byStatus.find((g) => !g.isActive)?._count ?? 0;
  const total =
    params.status === "all" ? active + inactive : params.status === "active" ? active : inactive;
  const pageCount = Math.max(1, Math.ceil(total / SERVICES_PAGE_SIZE));
  const page = Math.min(params.page, pageCount);

  const services = await db.service.findMany({
    where,
    orderBy: ORDER[params.sort],
    skip: (page - 1) * SERVICES_PAGE_SIZE,
    take: SERVICES_PAGE_SIZE,
    select: {
      id: true,
      name: true,
      description: true,
      isActive: true,
      requiresLocation: true,
      updatedAt: true,
      category: { select: { name: true, department: { select: { name: true } } } },
    },
  });
  const figures = await requestFigures(
    db,
    services.map((s) => s.id),
  );

  return {
    rows: services.map((s) => {
      const f = figures(s.id);
      return {
        id: s.id,
        name: s.name,
        description: s.description,
        categoryName: s.category.name,
        departmentName: s.category.department.name,
        isActive: s.isActive,
        requiresLocation: s.requiresLocation,
        openRequests: f.open,
        totalRequests: f.total,
        updatedAt: s.updatedAt,
      };
    }),
    total,
    page,
    pageCount,
    counts: { all: active + inactive, active, inactive },
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      departmentName: c.departmentName,
    })),
    departments,
  };
}

const SERVICE_EVENTS = [
  "SERVICE_CREATED",
  "SERVICE_UPDATED",
  "SERVICE_ACTIVATED",
  "SERVICE_DEACTIVATED",
] as const satisfies AuditAction[];
export type ServiceEventAction = (typeof SERVICE_EVENTS)[number];

export type ServiceDetails = {
  id: number;
  name: string;
  description: string;
  categoryId: number;
  categoryName: string;
  departmentName: string;
  isActive: boolean;
  requiresLocation: boolean;
  openRequests: number;
  totalRequests: number;
  createdAt: Date;
  updatedAt: Date;
  /** The last change, as the edit form sends it back: an older one is refused. */
  version: string;
  actions: ServiceActions;
  /** The last 10 changes, newest first. */
  history: {
    action: ServiceEventAction;
    actorName: string | null;
    detail: string | null;
    at: Date;
  }[];
  categories: CategoryOption[];
};

/**
 * One service for its admin page, or null for an unknown service or anyone but an active
 * admin (a page can't tell the two apart).
 */
export async function getServiceDetails(
  db: PrismaClient,
  actor: Actor,
  serviceId: number,
): Promise<ServiceDetails | null> {
  if (!can(actor.role, "manageServicesAndUsers")) return null;
  if (!Number.isSafeInteger(serviceId) || serviceId < 1) return null;
  const viewer = await db.user.findUnique({
    where: { id: actor.id },
    select: { role: true, isActive: true },
  });
  if (viewer?.role !== "ADMIN" || !viewer.isActive) return null;

  const service = await db.service.findUnique({
    where: { id: serviceId },
    select: {
      id: true,
      name: true,
      description: true,
      categoryId: true,
      isActive: true,
      requiresLocation: true,
      createdAt: true,
      updatedAt: true,
      category: { select: { name: true, department: { select: { name: true } } } },
    },
  });
  if (!service) return null;

  const [figures, events, categories] = await Promise.all([
    requestFigures(db, [service.id]),
    db.auditEvent.findMany({
      where: { targetId: String(service.id), action: { in: [...SERVICE_EVENTS] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 10,
      select: { action: true, actorId: true, detail: true, createdAt: true },
    }),
    categoryOptions(db),
  ]);
  const actorIds = [...new Set(events.map((e) => e.actorId).filter((id) => id !== null))];
  const actors = new Map(
    (
      await db.user.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, fullName: true },
      })
    ).map((u) => [u.id, u.fullName]),
  );
  const { open, total } = figures(service.id);

  return {
    id: service.id,
    name: service.name,
    description: service.description,
    categoryId: service.categoryId,
    categoryName: service.category.name,
    departmentName: service.category.department.name,
    isActive: service.isActive,
    requiresLocation: service.requiresLocation,
    openRequests: open,
    totalRequests: total,
    createdAt: service.createdAt,
    updatedAt: service.updatedAt,
    version: service.updatedAt.toISOString(),
    actions: serviceActions(actor, { isActive: service.isActive, requestCount: total }),
    history: events.map((e) => ({
      action: e.action as ServiceEventAction,
      actorName: e.actorId ? (actors.get(e.actorId) ?? null) : null,
      detail: e.detail,
      at: e.createdAt,
    })),
    categories,
  };
}
