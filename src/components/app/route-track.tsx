import { cn } from "@/lib/utils";
import { Check, X } from "lucide-react";

import type { RequestStatus } from "@/lib/domain/status";

import { STATUS_META } from "./status";

type Stop = {
  key: string;
  label: string;
  date?: string;
  state: "done" | "current" | "ahead";
  status?: RequestStatus;
};

/**
 * The route track: a Request shown as a short transit line.
 * `path` is the statuses the Request has passed through, in order, e.g.
 * ["PENDING", "IN_PROGRESS"]. A rejected Request ends at a red terminal stop.
 */
function buildStops(path: RequestStatus[], dates: Partial<Record<RequestStatus, string>>): Stop[] {
  const current = path.at(-1) ?? "PENDING";
  const visited = new Set(path);
  const stop = (status: RequestStatus, label: string): Stop => ({
    key: status,
    label,
    date: dates[status],
    status,
    state: status === current ? "current" : visited.has(status) ? "done" : "ahead",
  });

  if (current === "REJECTED") {
    return [
      stop("PENDING", "Submitted"),
      ...(visited.has("IN_PROGRESS") ? [stop("IN_PROGRESS", "In progress")] : []),
      stop("REJECTED", "Rejected"),
    ];
  }
  const stops = [
    stop("PENDING", "Submitted"),
    stop("IN_PROGRESS", "In progress"),
    stop("COMPLETED", "Completed"),
  ];
  // A completed Request has no "current" stop to wait at: every stop is done.
  return current === "COMPLETED" ? stops.map((s) => ({ ...s, state: "done" as const })) : stops;
}

export function RouteTrack({
  path,
  dates = {},
  size = "full",
  className,
  "aria-hidden": ariaHidden,
}: {
  path: RequestStatus[];
  dates?: Partial<Record<RequestStatus, string>>;
  size?: "full" | "compact";
  className?: string;
  /** Set when the track sits inside a link that already names the status. */
  "aria-hidden"?: boolean;
}) {
  const stops = buildStops(path, dates);
  const reachedIndex = Math.max(
    0,
    stops.findLastIndex((s) => s.state !== "ahead"),
  );
  const fill = stops.length > 1 ? (reachedIndex / (stops.length - 1)) * 100 : 0;
  const terminal = path.at(-1);
  const compact = size === "compact";
  const dot = compact ? "size-3.5" : "size-7";

  return (
    // The compact track repeats the status badge beside it, so screen readers skip it.
    <div
      aria-hidden={compact || ariaHidden || undefined}
      className={cn("relative", compact ? "w-28" : "w-full", className)}
    >
      {/* The line runs between the centres of the first and last stops. */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute h-[3px] rounded-full bg-line",
          compact ? "top-[5px]" : "top-[13px]",
        )}
        style={{ left: compact ? 7 : 14, right: compact ? 7 : 14 }}
      >
        <div
          className={cn(
            "h-full origin-left rounded-full motion-safe:animate-[route-draw_400ms_var(--ease-out)_both]",
            terminal === "REJECTED"
              ? "bg-rejected"
              : terminal === "COMPLETED"
                ? "bg-completed"
                : "bg-petrol-700",
          )}
          style={{ width: `${fill}%` }}
        />
      </div>
      <ol className="relative flex justify-between">
        {stops.map((s, i) => {
          const meta = s.status ? STATUS_META[s.status] : undefined;
          const align =
            i === 0
              ? "items-start text-left"
              : i === stops.length - 1
                ? "items-end text-right"
                : "items-center text-center";
          const isEnd = s.status === "COMPLETED" || s.status === "REJECTED";
          return (
            <li key={s.key} className={cn("flex min-w-0 flex-col gap-1.5", align)}>
              <span
                className={cn(
                  "grid shrink-0 place-items-center rounded-full border-2",
                  dot,
                  s.state === "ahead" && "border-line bg-surface",
                  s.state === "done" && !isEnd && "border-petrol-700 bg-petrol-700 text-white",
                  s.state === "done" && isEnd && cn("border-transparent text-white", meta?.mark),
                  s.state === "current" &&
                    cn("border-transparent text-white", meta?.mark, meta?.text),
                  s.state === "current" &&
                    "motion-safe:animate-[stop-pulse_900ms_var(--ease-out)_400ms_1]",
                )}
              >
                {!compact && s.state !== "ahead" ? (
                  s.status === "REJECTED" ? (
                    <X aria-hidden="true" className="size-4 text-white" strokeWidth={3} />
                  ) : s.state === "done" ? (
                    <Check aria-hidden="true" className="size-4 text-white" strokeWidth={3} />
                  ) : (
                    <span className="size-2 rounded-full bg-white" />
                  )
                ) : null}
              </span>
              <span className={cn(compact ? "sr-only" : "flex flex-col")}>
                <span
                  className={cn(
                    "text-small font-semibold",
                    s.state === "ahead" ? "text-ink-muted" : "text-ink",
                  )}
                >
                  {s.label}
                </span>
                <span className="sr-only">
                  {s.state === "done"
                    ? ", done"
                    : s.state === "current"
                      ? ", current stage"
                      : ", not reached yet"}
                </span>
                {!compact && s.date ? (
                  <span className="text-caption text-ink-muted tabular">{s.date}</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
