import { CircleCheck, Clock3, LoaderCircle, CircleX, type LucideIcon } from "lucide-react";

import type { RequestStatus } from "@/lib/domain/status";

/** Words and icons for each Request Status: colour is never the only signal. */
export const STATUS_META: Record<
  RequestStatus,
  { label: string; icon: LucideIcon; badge: string; mark: string; text: string }
> = {
  PENDING: {
    label: "Pending",
    icon: Clock3,
    badge: "bg-pending-tint text-pending-ink",
    mark: "bg-pending",
    text: "text-pending-ink",
  },
  IN_PROGRESS: {
    label: "In progress",
    icon: LoaderCircle,
    badge: "bg-progress-tint text-progress-ink",
    mark: "bg-progress",
    text: "text-progress-ink",
  },
  COMPLETED: {
    label: "Completed",
    icon: CircleCheck,
    badge: "bg-completed-tint text-completed-ink",
    mark: "bg-completed",
    text: "text-completed-ink",
  },
  REJECTED: {
    label: "Rejected",
    icon: CircleX,
    badge: "bg-rejected-tint text-rejected-ink",
    mark: "bg-rejected",
    text: "text-rejected-ink",
  },
};
