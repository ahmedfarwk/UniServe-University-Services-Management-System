import {
  QUEUE_SORTS,
  QUEUE_STATUSES,
  type QueueSort,
  type QueueStatus,
} from "@/features/queue/queue-params";

/** Who has it: anyone, nobody yet, or someone. */
export const ASSIGNMENTS = ["any", "unassigned", "assigned"] as const;
export type Assignment = (typeof ASSIGNMENTS)[number];

export type AdminRequestParams = {
  query: string;
  /** "open" (the default) is Pending and In progress together. */
  status: QueueStatus;
  departmentId: number | null;
  categoryId: number | null;
  /** One service exactly (the link from a service's page); not one of the visible filters. */
  serviceId: number | null;
  assignment: Assignment;
  sort: QueueSort;
  /** Only requests completed or rejected in the last 30 days (the dashboard's figures). */
  closedRecently: boolean;
  page: number;
};

/** How far back "closed recently" looks: the dashboard's "Closed in the last 30 days". */
export const CLOSED_RECENTLY_DAYS = 30;

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value) ?? "";
const pick = <T extends string>(options: readonly T[], value: string, fallback: T): T =>
  (options as readonly string[]).includes(value) ? (value as T) : fallback;
const id = (value: string) => (/^[1-9]\d{0,8}$/.test(value) ? Number(value) : null);

/**
 * Reads ?q, ?status, ?department, ?category, ?service, ?assigned, ?sort, ?closed and ?page of All requests;
 * anything unknown is the default, so an odd address shows the default list, never an error.
 */
export function parseAdminRequestParams(params: {
  q?: Param;
  status?: Param;
  department?: Param;
  category?: Param;
  service?: Param;
  assigned?: Param;
  sort?: Param;
  closed?: Param;
  page?: Param;
}): AdminRequestParams {
  const page = first(params.page);
  return {
    query: first(params.q).trim().slice(0, 100),
    status: pick(QUEUE_STATUSES, first(params.status), "open"),
    departmentId: id(first(params.department)),
    categoryId: id(first(params.category)),
    serviceId: id(first(params.service)),
    assignment: pick(ASSIGNMENTS, first(params.assigned), "any"),
    // Oversight starts with what has waited longest.
    sort: pick(QUEUE_SORTS, first(params.sort), "oldest"),
    closedRecently: first(params.closed) === "30d",
    page: /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1,
  };
}

/** The All requests address for a choice of filters; defaults are left out. */
export function adminRequestsAddress(p: Partial<AdminRequestParams>): string {
  const params = new URLSearchParams();
  if (p.query?.trim()) params.set("q", p.query.trim());
  if (p.status && p.status !== "open") params.set("status", p.status);
  if (p.departmentId) params.set("department", String(p.departmentId));
  if (p.categoryId) params.set("category", String(p.categoryId));
  if (p.serviceId) params.set("service", String(p.serviceId));
  if (p.assignment && p.assignment !== "any") params.set("assigned", p.assignment);
  if (p.sort && p.sort !== "oldest") params.set("sort", p.sort);
  if (p.closedRecently) params.set("closed", "30d");
  if (p.page && p.page > 1) params.set("page", String(p.page));
  const search = params.toString();
  return search ? `/admin/requests?${search}` : "/admin/requests";
}
