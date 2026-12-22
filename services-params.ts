/** The Services page's search, filters, sort and page, all kept in the address. */
export const SERVICE_STATUSES = ["all", "active", "inactive"] as const;
export type ServiceStatusFilter = (typeof SERVICE_STATUSES)[number];

/** "requests": the most requested first; "updated": the most recently changed first. */
export const SERVICE_SORTS = ["name", "requests", "newest", "updated"] as const;
export type ServiceSort = (typeof SERVICE_SORTS)[number];

export type ServicesParams = {
  query: string;
  status: ServiceStatusFilter;
  categoryId: number | null;
  departmentId: number | null;
  sort: ServiceSort;
  page: number;
};

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value) ?? "";
const pick = <T extends string>(options: readonly T[], value: string, fallback: T): T =>
  (options as readonly string[]).includes(value) ? (value as T) : fallback;
const id = (value: string) => (/^[1-9]\d{0,8}$/.test(value) ? Number(value) : null);

/** Reads ?q, ?status, ?category, ?department, ?sort and ?page; anything odd is the default. */
export function parseServicesParams(params: {
  q?: Param;
  status?: Param;
  category?: Param;
  department?: Param;
  sort?: Param;
  page?: Param;
}): ServicesParams {
  const page = first(params.page);
  return {
    query: first(params.q).trim().slice(0, 100),
    status: pick(SERVICE_STATUSES, first(params.status), "all"),
    categoryId: id(first(params.category)),
    departmentId: id(first(params.department)),
    sort: pick(SERVICE_SORTS, first(params.sort), "name"),
    page: /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1,
  };
}

export function servicesAddress(p: Partial<ServicesParams>): string {
  const params = new URLSearchParams();
  if (p.query?.trim()) params.set("q", p.query.trim());
  if (p.status && p.status !== "all") params.set("status", p.status);
  if (p.categoryId) params.set("category", String(p.categoryId));
  if (p.departmentId) params.set("department", String(p.departmentId));
  if (p.sort && p.sort !== "name") params.set("sort", p.sort);
  if (p.page && p.page > 1) params.set("page", String(p.page));
  const search = params.toString();
  return search ? `/admin/services?${search}` : "/admin/services";
}
