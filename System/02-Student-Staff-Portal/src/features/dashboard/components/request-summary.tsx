import Link from "next/link";
import { Inbox } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { Panel } from "@/components/app/panel";
import { STATUS_META } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import type { RequestStatus } from "@/lib/domain/status";
import { cn } from "@/lib/utils";

const ORDER: RequestStatus[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"];

const plural = (n: number, one: string, many: string) =>
  `${formatNumber(n)} ${n === 1 ? one : many}`;

/**
 * The student's requests by status: one share bar (status colours, always with icon and
 * label beside them) and the exact count for each status. The list is the readable version;
 * the bar repeats it for the eye only.
 */
export function RequestSummary({
  counts,
  total,
  open,
}: {
  counts: Record<RequestStatus, number>;
  total: number;
  open: number;
}) {
  return (
    <Panel aria-labelledby="summary-title">
      <Panel.Header
        title={<span id="summary-title">Your requests</span>}
        description={
          total === 0 ? "You haven’t sent a request yet." : "Every request you’ve sent, by status."
        }
      />
      {total === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Nothing to follow yet"
          action={
            <Button asChild variant="secondary" size="sm">
              <Link href="/services">Browse services</Link>
            </Button>
          }
        >
          When you send a request, its status shows here: pending, in progress, completed or
          rejected.
        </EmptyState>
      ) : (
        <Panel.Body className="flex flex-col gap-5">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span
              className="text-title-lg leading-none font-bold text-ink tabular-nums"
              data-testid="open-count"
            >
              {formatNumber(open)}
            </span>
            <span className="text-body font-semibold text-ink">still open</span>
            <span className="text-small text-ink-muted" data-testid="total-count">
              of {plural(total, "request", "requests")} in all
            </span>
          </p>
          <div aria-hidden="true" className="flex h-3 w-full gap-0.5" data-testid="status-bar">
            {ORDER.filter((s) => counts[s] > 0).map((s) => (
              <span
                key={s}
                className={cn(
                  "h-full rounded-[4px] first:rounded-l-full last:rounded-r-full",
                  STATUS_META[s].mark,
                )}
                style={{ flexGrow: counts[s], flexBasis: 0, minWidth: 6 }}
              />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Requests by status">
            {ORDER.map((status) => {
              const { label, icon: Icon, text } = STATUS_META[status];
              return (
                <li key={status} data-status={status}>
                  <Link
                    href={`/requests?status=${status}`}
                    className="flex h-full flex-col gap-1 rounded-control border border-line px-3 py-2.5 transition-[border-color] duration-150 hover:border-petrol-700"
                  >
                    <span className="flex items-center gap-1.5 text-small font-semibold text-ink-muted">
                      <Icon aria-hidden="true" className={cn("size-4", text)} />
                      {label}
                    </span>
                    <span className="text-section font-bold text-ink tabular-nums" data-count>
                      {formatNumber(counts[status])}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel.Body>
      )}
    </Panel>
  );
}
