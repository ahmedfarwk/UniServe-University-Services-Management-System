import type { RequestStatus } from "@/lib/domain/status";

export const QUEUE_VIEWS = ["mine", "department"] as const;
export type QueueView = (typeof QUEUE_VIEWS)[number];

/** "open" is Pending and In progress together: the work still to do. */
export const QUEUE_STATUSES = [
  "open",
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "REJECTED",
  "all",
] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];
export const OPEN_STATUSES: RequestStatus[] = ["PENDING", "IN_PROGRESS"];

export const QUEUE_SORTS = ["oldest", "newest", "updated"] as const;
export type QueueSort = (typeof QUEUE_SORTS)[number];

export type QueueParams = {
  view: QueueView;
  query: string;
  status: QueueStatus;
  /** Department view only: requests nobody is assigned to yet. */
  unassignedOnly: boolean;
  sort: QueueSort;
  page: number;
};

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value) ?? "";
const pick = <T extends string>(options: readonly T[], value: string, fallback: T): T =>
  (options as readonly string[]).includes(value) ? (value as T) : fallback;

/** Reads ?view, ?q, ?status, ?unassigned, ?sort and ?page; anything unknown is the default. */
export function parseQueueParams(params: {
  view?: Param;
  q?: Param;
  status?: Param;
  unassigned?: Param;
  sort?: Param;
  page?: Param;
}): QueueParams {
  const view = pick(QUEUE_VIEWS, first(params.view), "mine");
  const page = first(params.page);
  return {
    view,
    query: first(params.q).trim().slice(0, 100),
    status: pick(QUEUE_STATUSES, first(params.status), "open"),
    unassignedOnly: view === "department" && first(params.unassigned) === "1",
    // A work queue shows the longest-waiting first.
    sort: pick(QUEUE_SORTS, first(params.sort), "oldest"),
    page: /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1,
  };
}

/** The queue address for a view; defaults are left out. */
export function queueAddress(p: Partial<QueueParams>): string {
  const params = new URLSearchParams();
  if (p.view && p.view !== "mine") params.set("view", p.view);
  if (p.query?.trim()) params.set("q", p.query.trim());
  if (p.status && p.status !== "open") params.set("status", p.status);
  if (p.unassignedOnly && p.view === "department") params.set("unassigned", "1");
  if (p.sort && p.sort !== "oldest") params.set("sort", p.sort);
  if (p.page && p.page > 1) params.set("page", String(p.page));
  const search = params.toString();
  return search ? `/queue?${search}` : "/queue";
}
