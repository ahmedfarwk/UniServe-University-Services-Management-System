import type { RequestStatus } from "@/lib/domain/status";

export const REQUEST_SORTS = ["newest", "oldest", "updated"] as const;
export type RequestSort = (typeof REQUEST_SORTS)[number];
export const STATUSES: RequestStatus[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"];

export type RequestListParams = {
  query: string;
  status: RequestStatus | null;
  sort: RequestSort;
  page: number;
};

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Reads ?q, ?status, ?sort and ?page; anything unknown falls back to the default. */
export function parseRequestListParams(params: {
  q?: Param;
  status?: Param;
  sort?: Param;
  page?: Param;
}): RequestListParams {
  const status = first(params.status);
  const sort = first(params.sort);
  const page = first(params.page);
  return {
    query: first(params.q).trim().slice(0, 100),
    status: (STATUSES as string[]).includes(status) ? (status as RequestStatus) : null,
    sort: (REQUEST_SORTS as readonly string[]).includes(sort) ? (sort as RequestSort) : "newest",
    page: /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1,
  };
}

/** The My Requests address for a view; defaults are left out. */
export function requestListAddress(p: Partial<RequestListParams>): string {
  const params = new URLSearchParams();
  if (p.query?.trim()) params.set("q", p.query.trim());
  if (p.status) params.set("status", p.status);
  if (p.sort && p.sort !== "newest") params.set("sort", p.sort);
  if (p.page && p.page > 1) params.set("page", String(p.page));
  const search = params.toString();
  return search ? `/requests?${search}` : "/requests";
}
