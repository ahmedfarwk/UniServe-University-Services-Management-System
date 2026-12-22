/** The Users page's search, filters, sort and page, all kept in the address. */
export const ROLE_FILTERS = ["all", "STUDENT", "STAFF", "ADMIN"] as const;
export type RoleFilter = (typeof ROLE_FILTERS)[number];

/** "temporary": must choose a new password at their next sign-in. */
export const STATUS_FILTERS = ["all", "active", "inactive", "temporary"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const USER_SORTS = ["name", "newest", "oldest"] as const;
export type UserSort = (typeof USER_SORTS)[number];

export type UsersParams = {
  query: string;
  role: RoleFilter;
  status: StatusFilter;
  departmentId: number | null;
  sort: UserSort;
  page: number;
};

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value) ?? "";
const pick = <T extends string>(options: readonly T[], value: string, fallback: T): T =>
  (options as readonly string[]).includes(value) ? (value as T) : fallback;

/** Reads ?q, ?role, ?status, ?department, ?sort and ?page; anything odd is the default. */
export function parseUsersParams(params: {
  q?: Param;
  role?: Param;
  status?: Param;
  department?: Param;
  sort?: Param;
  page?: Param;
}): UsersParams {
  const department = first(params.department);
  const page = first(params.page);
  return {
    query: first(params.q).trim().slice(0, 100),
    role: pick(ROLE_FILTERS, first(params.role), "all"),
    status: pick(STATUS_FILTERS, first(params.status), "all"),
    departmentId: /^[1-9]\d{0,8}$/.test(department) ? Number(department) : null,
    sort: pick(USER_SORTS, first(params.sort), "name"),
    page: /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1,
  };
}

export function usersAddress(p: Partial<UsersParams>): string {
  const params = new URLSearchParams();
  if (p.query?.trim()) params.set("q", p.query.trim());
  if (p.role && p.role !== "all") params.set("role", p.role);
  if (p.status && p.status !== "all") params.set("status", p.status);
  if (p.departmentId) params.set("department", String(p.departmentId));
  if (p.sort && p.sort !== "name") params.set("sort", p.sort);
  if (p.page && p.page > 1) params.set("page", String(p.page));
  const search = params.toString();
  return search ? `/admin/users?${search}` : "/admin/users";
}
