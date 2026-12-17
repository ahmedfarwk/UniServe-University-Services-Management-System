import { cn } from "@/lib/utils";

import type { RequestStatus } from "@/lib/domain/status";

import { STATUS_META } from "./status";

export function StatusBadge({ status, className }: { status: RequestStatus; className?: string }) {
  const { label, icon: Icon, badge } = STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-control px-2.5 text-small font-semibold whitespace-nowrap",
        badge,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
      {label}
    </span>
  );
}
